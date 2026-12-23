
import { projectNotFound, queuedMessageNotFound, StaleStateError } from "#shared/errors.ts"
import path from "node:path"
import type { AgentProvider, ModelOptions, QueuedChatMessage, StackBinding } from "#shared/types.ts"
import { STORE_VERSION, DEFAULT_CHAT_TITLE } from "#shared/types.ts"
import { GLOBAL_PROMPT_APPEND_MAX_CHARS } from "#shared/app-settings-types.ts"
import type { ChatPermissionPolicyOverride, ToolRequest, ToolRequestDecision, ToolRequestStatus } from "#shared/permission-policy.ts"
import type { PeerInboundMode } from "#shared/peer-messaging/inbound.ts"
import type { HarnessProblemReport, HarnessProblemRetryRoute } from "#shared/harness-problem.ts"
import { harnessOf, type HarnessProfile } from "#shared/harness-profile.ts"
import type {
  ChatEvent,
  ChatRecord,
  ProjectEvent,
  ProjectRecord,
  QueuedMessageEvent,
  StackEvent,
  StackRecord,
  StoreState,
  ToolRequestEvent,
  TurnEvent,
  TurnRunConfig,
} from "#server/events.ts"
import { canFormStack, STACK_MIN_PROJECTS } from "#shared/stacks.ts"
import { resolveLocalPath } from "#server/paths.ts"
import { liveRecord, requireLiveChat, requireLiveProject, requireLiveStack } from "#server/event-store-lookup.ts"


export type OpenProjectResult =
  | { kind: "existing"; project: ProjectRecord }
  | {
      kind: "new"
      event: Extract<ProjectEvent, { type: "project_opened" }>
      harnessEvent?: Extract<ProjectEvent, { type: "project_harness_set" }>
    }

export type FolderIdentity = (localPath: string) => string | null

export function buildOpenProjectResult(
  state: Pick<StoreState, "projectsById" | "projectIdsByPath">,
  localPath: string,
  newProjectHarness: HarnessProfile,
  folderIdentity: FolderIdentity,
  title?: string,
): OpenProjectResult {
  const normalized = resolveLocalPath(localPath)
  const existingId = state.projectIdsByPath.get(normalized)
  if (existingId) {
    const existing = state.projectsById.get(existingId)
    if (existing && !existing.deletedAt) return { kind: "existing", project: existing }
  }
  const identity = folderIdentity(normalized)
  const sameFolder = (candidate: string) => candidate === normalized || (identity !== null && folderIdentity(candidate) === identity)
  const projects = [...state.projectsById.values()]
  const liveAlias = projects.find((p) => !p.deletedAt && sameFolder(p.localPath))
  if (liveAlias) return { kind: "existing", project: liveAlias }
  const hiddenProject = projects.find((p) => p.deletedAt && sameFolder(p.localPath))
  const projectId = hiddenProject?.id ?? crypto.randomUUID()
  const event: Extract<ProjectEvent, { type: "project_opened" }> = {
    v: STORE_VERSION,
    type: "project_opened",
    timestamp: Date.now(),
    projectId,
    localPath: hiddenProject?.localPath ?? normalized,
    title: title?.trim() || path.basename(normalized) || normalized,
  }
  if (hiddenProject) return { kind: "new", event }
  const harnessEvent: Extract<ProjectEvent, { type: "project_harness_set" }> = {
    v: STORE_VERSION,
    type: "project_harness_set",
    timestamp: event.timestamp,
    projectId,
    harness: newProjectHarness,
  }
  return { kind: "new", event, harnessEvent }
}

export function buildRemoveProjectEvent(
  projectsById: Map<string, { id: string; deletedAt?: number }>,
  projectId: string,
): ProjectEvent {
  requireLiveProject(projectsById, projectId)
  return { v: STORE_VERSION, type: "project_removed", timestamp: Date.now(), projectId }
}

export function buildDeleteProjectEvents(
  state: Pick<StoreState, "projectsById" | "stacksById">,
  projectId: string,
): Array<ProjectEvent | StackEvent> {
  if (!state.projectsById.has(projectId)) throw projectNotFound()
  const timestamp = Date.now()
  const stackEvents: StackEvent[] = [...state.stacksById.values()]
    .filter((stack) => !stack.deletedAt && stack.projectIds.includes(projectId))
    .map((stack) => stack.projectIds.length <= 2
      ? { v: STORE_VERSION, type: "stack_removed", timestamp, stackId: stack.id }
      : { v: STORE_VERSION, type: "stack_project_removed", timestamp, stackId: stack.id, projectId })
  return [...stackEvents, { v: STORE_VERSION, type: "project_deleted", timestamp, projectId }]
}

export function buildSetProjectStarEvent(
  projectsById: Map<string, { id: string; deletedAt?: number }>,
  projectId: string,
  starred: boolean,
): ProjectEvent {
  requireLiveProject(projectsById, projectId)
  const now = Date.now()
  return {
    v: STORE_VERSION,
    type: "project_star_set",
    timestamp: now,
    projectId,
    starredAt: starred ? now : null,
  }
}


export function buildCreateStackEvent(
  state: Pick<StoreState, "projectsById" | "stacksById">,
  title: string,
  projectIds: string[],
): StackEvent & { stackId: string } {
  const trimmed = title.trim()
  if (trimmed === "") throw new Error("Stack title cannot be empty")
  if (!canFormStack(projectIds.length)) throw new Error(`Stack requires at least ${STACK_MIN_PROJECTS} projects`)
  if (new Set(projectIds).size !== projectIds.length) throw new Error("Stack projectIds contain duplicates")
  for (const id of projectIds) {
    requireLiveProject(state.projectsById, id, { namedInError: true })
  }
  const stackId = crypto.randomUUID()
  return {
    v: STORE_VERSION,
    type: "stack_added",
    timestamp: Date.now(),
    stackId,
    title: trimmed,
    projectIds: [...projectIds],
  }
}

export function buildRenameStackEvent(
  stacksById: Map<string, StackRecord>,
  stackId: string,
  title: string,
): StackEvent | null {
  const stack = requireLiveStack(stacksById, stackId)
  const trimmed = title.trim()
  if (trimmed === "") throw new Error("Stack title cannot be empty")
  if (trimmed === stack.title) return null
  return { v: STORE_VERSION, type: "stack_renamed", timestamp: Date.now(), stackId, title: trimmed }
}

function normalizeInstructionsEdit(current: string | undefined, next: string): string | null {
  const trimmed = next.trim()
  if (trimmed.length > GLOBAL_PROMPT_APPEND_MAX_CHARS) {
    throw new Error(`instructions must be ${GLOBAL_PROMPT_APPEND_MAX_CHARS} characters or fewer`)
  }
  if (trimmed === (current ?? "")) return null
  return trimmed
}

export function buildSetProjectInstructionsEvent(
  projectsById: Map<string, ProjectRecord>,
  projectId: string,
  instructions: string,
): ProjectEvent | null {
  const project = requireLiveProject(projectsById, projectId)
  const next = normalizeInstructionsEdit(project.instructions, instructions)
  if (next === null) return null
  return { v: STORE_VERSION, type: "project_instructions_set", timestamp: Date.now(), projectId, instructions: next }
}

export function buildSetProjectHarnessEvent(
  projectsById: Map<string, ProjectRecord>,
  projectId: string,
  harness: HarnessProfile,
): ProjectEvent | null {
  const project = requireLiveProject(projectsById, projectId)
  if (JSON.stringify(harness) === JSON.stringify(harnessOf(project))) return null
  return { v: STORE_VERSION, type: "project_harness_set", timestamp: Date.now(), projectId, harness }
}

export function buildSetStackInstructionsEvent(
  stacksById: Map<string, StackRecord>,
  stackId: string,
  instructions: string,
): StackEvent | null {
  const stack = requireLiveStack(stacksById, stackId)
  const next = normalizeInstructionsEdit(stack.instructions, instructions)
  if (next === null) return null
  return { v: STORE_VERSION, type: "stack_instructions_set", timestamp: Date.now(), stackId, instructions: next }
}

export function buildRemoveStackEvent(
  stacksById: Map<string, StackRecord>,
  stackId: string,
): StackEvent | null {
  const stack = stacksById.get(stackId)
  if (!stack) throw new Error("Stack not found")
  if (stack.deletedAt) return null
  return { v: STORE_VERSION, type: "stack_removed", timestamp: Date.now(), stackId }
}

export function buildAddProjectToStackEvent(
  state: Pick<StoreState, "projectsById" | "stacksById">,
  stackId: string,
  projectId: string,
): StackEvent | null {
  const stack = requireLiveStack(state.stacksById, stackId)
  requireLiveProject(state.projectsById, projectId)
  if (stack.projectIds.includes(projectId)) return null
  return { v: STORE_VERSION, type: "stack_project_added", timestamp: Date.now(), stackId, projectId }
}

export interface StackEdit {
  title: string
  instructions: string
  baseTitle: string
  baseInstructions: string
  baseProjectIds: readonly string[]
  projectIds: readonly string[]
}

function requireAddableProject(projectsById: Map<string, ProjectRecord>, projectId: string): void {
  const project = projectsById.get(projectId)
  if (project && !project.deletedAt) return
  throw new StaleStateError(project
    ? `${project.title} (${project.localPath}) was hidden after this form opened. Deselect it, or reopen its folder, and save again.`
    : `A chosen project no longer exists. Deselect it and save again.`)
}

function mergedStackText(base: string, current: string, edited: string, conflict: (current: string) => string): string | null {
  if (edited === base || edited === current) return null
  if (current !== base) throw new StaleStateError(conflict(current))
  return edited
}

const STACK_TEXT_CONFLICT_FIX = "Nothing was saved and your changes are still in the form. Cancel and edit the stack again to start from the latest version."

export function buildUpdateStackEvents(
  state: Pick<StoreState, "projectsById" | "stacksById">,
  stackId: string,
  edit: StackEdit,
): StackEvent[] {
  const stack = state.stacksById.get(stackId)
  if (!stack || stack.deletedAt) throw new StaleStateError("This stack was deleted after this form opened. Cancel to close the form.")
  const editedTitle = edit.title.trim()
  if (editedTitle === "") throw new Error("Stack title cannot be empty")
  const editedInstructions = normalizeInstructionsEdit(undefined, edit.instructions) ?? ""
  const title = mergedStackText(edit.baseTitle.trim(), stack.title, editedTitle, (current) =>
    `This stack was renamed to “${current}” after this form opened. ${STACK_TEXT_CONFLICT_FIX}`)
  const instructions = mergedStackText(edit.baseInstructions.trim(), stack.instructions ?? "", editedInstructions, () =>
    `This stack's instructions were changed after this form opened. ${STACK_TEXT_CONFLICT_FIX}`)
  const toAdd = [...new Set(edit.projectIds)].filter((id) => !edit.baseProjectIds.includes(id) && !stack.projectIds.includes(id))
  for (const id of toAdd) requireAddableProject(state.projectsById, id)
  const toRemove = stack.projectIds.filter((id) => edit.baseProjectIds.includes(id) && !edit.projectIds.includes(id))
  if (!canFormStack(stack.projectIds.length + toAdd.length - toRemove.length)) {
    throw new Error(`Stack must keep at least ${STACK_MIN_PROJECTS} projects. Delete the stack instead.`)
  }
  const timestamp = Date.now()
  const events: StackEvent[] = []
  if (title !== null) events.push({ v: STORE_VERSION, type: "stack_renamed", timestamp, stackId, title })
  if (instructions !== null) events.push({ v: STORE_VERSION, type: "stack_instructions_set", timestamp, stackId, instructions })
  for (const projectId of toAdd) events.push({ v: STORE_VERSION, type: "stack_project_added", timestamp, stackId, projectId })
  for (const projectId of toRemove) events.push({ v: STORE_VERSION, type: "stack_project_removed", timestamp, stackId, projectId })
  return events
}

export function buildRemoveProjectFromStackEvent(
  stacksById: Map<string, StackRecord>,
  stackId: string,
  projectId: string,
): StackEvent | null {
  const stack = requireLiveStack(stacksById, stackId)
  if (!stack.projectIds.includes(projectId)) return null
  if (!canFormStack(stack.projectIds.length - 1)) {
    throw new Error(`Stack must keep at least ${STACK_MIN_PROJECTS} projects. Delete the stack instead.`)
  }
  return { v: STORE_VERSION, type: "stack_project_removed", timestamp: Date.now(), stackId, projectId }
}


export function computeNewSidebarOrder(
  projectsById: Map<string, { deletedAt?: number }>,
  currentOrder: string[],
  requestedIds: string[],
): string[] | null {
  const valid = requestedIds.filter((id) => liveRecord(projectsById, id) !== null)
  const unique = [...new Set(valid)]
  if (
    unique.length === currentOrder.length
    && unique.every((id, i) => currentOrder[i] === id)
  ) {
    return null
  }
  return unique
}


function validateStackBindings(
  projectsById: Pick<StoreState, "projectsById">["projectsById"],
  bindings: readonly StackBinding[],
  primaryProjectId: string,
  stack: StackRecord | null,
): void {
  if (bindings.length === 0) throw new Error("stackBindings cannot be empty")
  const primaries = bindings.filter((b) => b.role === "primary")
  if (primaries.length !== 1) throw new Error("Exactly one primary binding required")
  const seenProjects = new Set<string>()
  for (const binding of bindings) {
    if (seenProjects.has(binding.projectId)) throw new Error("Duplicate projectId in stackBindings")
    seenProjects.add(binding.projectId)
    if (stack && !stack.projectIds.includes(binding.projectId)) {
      throw new Error(`Binding projectId not a member of stack: ${binding.projectId}`)
    }
    requireLiveProject(projectsById, binding.projectId, { namedInError: true })
    if (typeof binding.worktreePath !== "string" || binding.worktreePath.trim() === "") {
      throw new Error("worktreePath must be a non-empty string")
    }
  }
  if (primaries[0].projectId !== primaryProjectId) {
    throw new Error("Primary binding projectId must match the chat projectId")
  }
}

export function buildAttachChatProjectsEvent(
  state: Pick<StoreState, "chatsById" | "projectsById">,
  chatId: string,
  stackBindings: readonly StackBinding[],
): ChatEvent | null {
  const chat = requireLiveChat(state.chatsById, chatId)
  validateStackBindings(state.projectsById, stackBindings, chat.projectId, null)
  const current = chat.stackBindings ?? []
  const unchanged = current.length === stackBindings.length
    && current.every((binding, i) => {
      const next = stackBindings[i]
      return next !== undefined
        && next.projectId === binding.projectId
        && next.worktreePath === binding.worktreePath
        && next.role === binding.role
    })
  if (unchanged) return null
  return {
    v: STORE_VERSION,
    type: "chat_projects_attached",
    timestamp: Date.now(),
    chatId,
    stackBindings: stackBindings.map((b) => ({ ...b })),
  }
}

export function buildCreateChatEvent(
  state: Pick<StoreState, "projectsById" | "stacksById">,
  projectId: string,
  options?: { stackId?: string; stackBindings?: StackBinding[] },
): ChatEvent & { chatId: string } {
  requireLiveProject(state.projectsById, projectId)

  if (options?.stackId !== undefined && options.stackBindings === undefined) {
    throw new Error("stackId requires stackBindings")
  }

  if (options?.stackBindings !== undefined) {
    const stack = options.stackId === undefined ? null : requireLiveStack(state.stacksById, options.stackId)
    validateStackBindings(state.projectsById, options.stackBindings, projectId, stack)
  }

  const chatId = crypto.randomUUID()
  return {
    v: STORE_VERSION,
    type: "chat_created",
    timestamp: Date.now(),
    chatId,
    projectId,
    title: DEFAULT_CHAT_TITLE,
    ...(options?.stackId !== undefined ? { stackId: options.stackId } : {}),
    ...(options?.stackBindings !== undefined
      ? { stackBindings: options.stackBindings.map((b) => ({ ...b })) }
      : {}),
  }
}

export function buildRenameChatEvent(
  chatsById: Map<string, ChatRecord>,
  chatId: string,
  title: string,
): ChatEvent | null {
  const trimmed = title.trim()
  if (!trimmed) return null
  const chat = requireLiveChat(chatsById, chatId)
  if (chat.title === trimmed) return null
  return { v: STORE_VERSION, type: "chat_renamed", timestamp: Date.now(), chatId, title: trimmed }
}

export function buildArchiveChatEvent(chatsById: Map<string, ChatRecord>, chatId: string): ChatEvent {
  requireLiveChat(chatsById, chatId)
  return { v: STORE_VERSION, type: "chat_archived", timestamp: Date.now(), chatId }
}

export function buildSetChatPinEvent(chatsById: Map<string, ChatRecord>, chatId: string, pinned: boolean): ChatEvent {
  requireLiveChat(chatsById, chatId)
  const now = Date.now()
  return { v: STORE_VERSION, type: "chat_pin_set", timestamp: now, chatId, pinnedAt: pinned ? now : null }
}

export function buildUnarchiveChatEvent(chatsById: Map<string, ChatRecord>, chatId: string): ChatEvent {
  requireLiveChat(chatsById, chatId)
  return { v: STORE_VERSION, type: "chat_unarchived", timestamp: Date.now(), chatId }
}


export function buildChatProviderEvent(
  chatsById: Map<string, ChatRecord>,
  chatId: string,
  provider: AgentProvider,
): ChatEvent | null {
  const chat = requireLiveChat(chatsById, chatId)
  if (chat.provider === provider) return null
  return { v: STORE_VERSION, type: "chat_provider_set", timestamp: Date.now(), chatId, provider }
}

export function buildChatModelEvent(
  chatsById: Map<string, ChatRecord>,
  chatId: string,
  model: string,
  modelOptions?: ModelOptions,
): ChatEvent | null {
  const chat = requireLiveChat(chatsById, chatId)
  const unchanged = chat.model === model
    && JSON.stringify(chat.modelOptions ?? null) === JSON.stringify(modelOptions ?? null)
  if (unchanged) return null
  return {
    v: STORE_VERSION,
    type: "chat_model_set",
    timestamp: Date.now(),
    chatId,
    model,
    ...(modelOptions !== undefined ? { modelOptions } : {}),
  }
}

export function buildPlanModeEvent(
  chatsById: Map<string, ChatRecord>,
  chatId: string,
  planMode: boolean,
): ChatEvent | null {
  const chat = requireLiveChat(chatsById, chatId)
  if (chat.planMode === planMode) return null
  return { v: STORE_VERSION, type: "chat_plan_mode_set", timestamp: Date.now(), chatId, planMode }
}

export function buildCompactFailuresEvent(
  chatsById: Map<string, ChatRecord>,
  chatId: string,
  compactFailureCount: number,
): ChatEvent | null {
  const chat = requireLiveChat(chatsById, chatId)
  if ((chat.compactFailureCount ?? 0) === compactFailureCount) return null
  return {
    v: STORE_VERSION, type: "chat_compact_failures_set", timestamp: Date.now(),
    chatId, compactFailureCount,
  }
}

export function buildHarnessProblemEvent(
  chatsById: Map<string, ChatRecord>,
  chatId: string,
  report: HarnessProblemReport,
): ChatEvent {
  requireLiveChat(chatsById, chatId)
  const { origin, runId, kind, summary, detail, path: problemPath, cronRun } = report
  return {
    v: STORE_VERSION, type: "harness_problem_reported", timestamp: Date.now(), chatId, origin, problemKind: kind, summary,
    ...(runId === undefined ? {} : { runId }),
    ...(detail === undefined ? {} : { detail }),
    ...(problemPath === undefined ? {} : { path: problemPath }),
    ...(cronRun === undefined ? {} : { cronRun }),
  }
}

export interface HarnessProblemRetry {
  reportedAt: number
  route: HarnessProblemRetryRoute
  note?: string
}

export function buildHarnessProblemRetriedEvent(
  chatsById: Map<string, ChatRecord>,
  chatId: string,
  retry: HarnessProblemRetry,
): ChatEvent {
  requireLiveChat(chatsById, chatId)
  const { reportedAt, route, note } = retry
  return {
    v: STORE_VERSION, type: "harness_problem_retried", timestamp: Date.now(), chatId, reportedAt, route,
    ...(note === undefined ? {} : { note }),
  }
}

export function buildChatReadStateEvent(
  chatsById: Map<string, ChatRecord>,
  chatId: string,
  unread: boolean,
): ChatEvent | null {
  const chat = requireLiveChat(chatsById, chatId)
  if (chat.unread === unread) return null
  return { v: STORE_VERSION, type: "chat_read_state_set", timestamp: Date.now(), chatId, unread }
}

export function buildChatPolicyOverrideEvent(
  chatsById: Map<string, ChatRecord>,
  chatId: string,
  policyOverride: ChatPermissionPolicyOverride | null,
): ChatEvent {
  requireLiveChat(chatsById, chatId)
  return {
    v: STORE_VERSION, type: "chat_policy_override_set", timestamp: Date.now(),
    chatId, policyOverride,
  }
}

export function buildChatPeerInboundEvent(
  chatsById: Map<string, ChatRecord>,
  chatId: string,
  peerInbound: PeerInboundMode | null,
): ChatEvent {
  requireLiveChat(chatsById, chatId)
  return {
    v: STORE_VERSION, type: "chat_peer_inbound_set", timestamp: Date.now(),
    chatId, peerInbound,
  }
}

export function buildChatSourceHashEvent(
  chatsById: Map<string, ChatRecord>,
  chatId: string,
  sourceHash: string | null,
  sourceSessionId?: string,
): ChatEvent | null {
  const chat = requireLiveChat(chatsById, chatId)
  const sessionUnchanged = sourceSessionId === undefined || chat.importedSessionId === sourceSessionId
  if (chat.sourceHash === sourceHash && sessionUnchanged) return null
  return {
    v: STORE_VERSION,
    type: "chat_source_hash_set",
    timestamp: Date.now(),
    chatId,
    sourceHash,
    ...(sourceSessionId === undefined ? {} : { sourceSessionId }),
  }
}


export function buildEnqueueMessageResult(
  chatsById: Map<string, ChatRecord>,
  chatId: string,
  message: Omit<QueuedChatMessage, "id" | "createdAt"> & Partial<Pick<QueuedChatMessage, "id" | "createdAt">>,
): { event: QueuedMessageEvent; queuedMessage: QueuedChatMessage } {
  requireLiveChat(chatsById, chatId)
  const queuedMessage: QueuedChatMessage = {
    ...message,
    id: message.id ?? crypto.randomUUID(),
    attachments: [...(message.attachments ?? [])],
    createdAt: message.createdAt ?? Date.now(),
  }
  const event: QueuedMessageEvent = {
    v: STORE_VERSION,
    type: "queued_message_enqueued",
    timestamp: queuedMessage.createdAt,
    chatId,
    message: queuedMessage,
  }
  return { event, queuedMessage }
}

export function buildRemoveQueuedMessageEvent(
  chatsById: Map<string, ChatRecord>,
  queuedMessagesByChatId: Map<string, QueuedChatMessage[]>,
  chatId: string,
  queuedMessageId: string,
): QueuedMessageEvent {
  requireLiveChat(chatsById, chatId)
  const existing = queuedMessagesByChatId.get(chatId) ?? []
  if (!existing.some((e) => e.id === queuedMessageId)) throw queuedMessageNotFound()
  return {
    v: STORE_VERSION, type: "queued_message_removed",
    timestamp: Date.now(), chatId, queuedMessageId,
  }
}


export function buildTurnStartedEvent(
  chatsById: Map<string, ChatRecord>,
  chatId: string,
  runConfig?: TurnRunConfig,
): TurnEvent {
  requireLiveChat(chatsById, chatId)
  return {
    v: STORE_VERSION, type: "turn_started", timestamp: Date.now(),
    chatId, ...(runConfig ? { runConfig } : {}),
  }
}

export function buildTurnFinishedEvent(chatsById: Map<string, ChatRecord>, chatId: string): TurnEvent {
  requireLiveChat(chatsById, chatId)
  return { v: STORE_VERSION, type: "turn_finished", timestamp: Date.now(), chatId }
}

export function buildTurnFailedEvent(
  chatsById: Map<string, ChatRecord>,
  chatId: string,
  error: string,
): TurnEvent {
  requireLiveChat(chatsById, chatId)
  return { v: STORE_VERSION, type: "turn_failed", timestamp: Date.now(), chatId, error }
}

export function buildTurnCancelledEvent(chatsById: Map<string, ChatRecord>, chatId: string): TurnEvent {
  requireLiveChat(chatsById, chatId)
  return { v: STORE_VERSION, type: "turn_cancelled", timestamp: Date.now(), chatId }
}

export function buildSessionTokenEvent(
  chatsById: Map<string, ChatRecord>,
  chatId: string,
  provider: AgentProvider,
  sessionToken: string | null,
): TurnEvent | null {
  const chat = requireLiveChat(chatsById, chatId)
  if ((chat.sessionTokensByProvider[provider] ?? null) === sessionToken) return null
  return {
    v: STORE_VERSION, type: "session_token_set", timestamp: Date.now(),
    chatId, sessionToken, provider,
  }
}

export function buildPendingForkSessionTokenEvent(
  chatsById: Map<string, ChatRecord>,
  chatId: string,
  value: { provider: AgentProvider; token: string } | null,
): TurnEvent | null {
  const chat = requireLiveChat(chatsById, chatId)
  const current = chat.pendingForkSessionToken ?? null
  const same =
    (current == null && value == null)
    || (current != null && value != null
      && current.provider === value.provider
      && current.token === value.token)
  if (same) return null
  return {
    v: STORE_VERSION, type: "pending_fork_session_token_set", timestamp: Date.now(),
    chatId,
    pendingForkSessionToken: value?.token ?? null,
    provider: value?.provider,
  }
}


export function buildPutToolRequestEvent(req: ToolRequest): ToolRequestEvent {
  return { v: STORE_VERSION, type: "tool_request_put", timestamp: Date.now(), request: req }
}

export function buildResolveToolRequestEvent(
  toolRequestsById: Map<string, ToolRequest>,
  id: string,
  args: {
    status: ToolRequestStatus
    decision?: ToolRequestDecision
    resolvedAt: number
    mismatchReason?: string
  },
): ToolRequestEvent {
  if (!toolRequestsById.has(id)) throw new Error(`resolveToolRequest: unknown id ${id}`)
  return {
    v: STORE_VERSION,
    type: "tool_request_resolved",
    timestamp: Date.now(),
    id,
    status: args.status,
    decision: args.decision,
    resolvedAt: args.resolvedAt,
    mismatchReason: args.mismatchReason,
  }
}


export type { ProjectRecord } from "#server/events.ts"
