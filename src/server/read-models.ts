import process from "node:process"
import type {
  AgentProvider,
  ChatActivity,
  ChatBackgroundTask,
  ChatRuntime,
  ChatSnapshot,
  ChatStateTimings,
  ClaudeSessionLifecycleStatus,
  CustomModelEntry,
  KannaStatus,
  LocalProjectsSnapshot,
  LoopRateLimitInfo,
  SidebarChatRow,
  SidebarData,
  SidebarProjectGroup,
  StackSummary,
  SubagentRunSnapshot,
  SubagentRunSummary,
} from "#shared/types.ts"
import { mergeCustomModels, SUBAGENT_RECENT_ENTRY_LIMIT } from "#shared/types.ts"
import type { ProviderCatalogEntry } from "#shared/provider-model-types.ts"
import { withCustomProviders, type CustomProviderPublic } from "#shared/custom-providers.ts"
import { buildLoopProgress } from "#shared/loop-progress.ts"
import { currentNativeTasks, deriveChatTasks, unmigratedLegacyTasks, type ChatTaskProjection } from "#shared/chat-tasks/read-model.ts"
import type { ChatRecord, ChatTimingState, StoreState } from "#server/events.ts"
import { resolveLocalPath } from "#server/paths.ts"
import { resolveSpawnPaths, resolveStackProjects } from "#server/claude-session-config.ts"
import { aggregateStackActivity } from "#shared/stack-activity.ts"
import { SERVER_PROVIDERS } from "#server/provider-catalog.ts"
import { deriveChatSchedules, deriveLoopState } from "#server/auto-continue/read-model.ts"
import { deriveCronJobs } from "#server/cron/read-model.ts"
import { cronJobRunProvider } from "#shared/cron/types.ts"
import type { CronJobSnapshot } from "#shared/cron/types.ts"
import type { WorkflowRegistry } from "#server/workflow-registry.ts"

const EMPTY_CRON_JOBS: readonly CronJobSnapshot[] = []
import { deriveChatTunnels } from "#server/cloudflare-tunnel/read-model.ts"
import type { CloudflareTunnelEvent } from "#server/cloudflare-tunnel/events.ts"
import { liveRecord } from "#server/event-store-lookup.ts"

export const ACTIVE_SESSION_IDLE_GAP_MS = 30 * 60 * 1_000
const SIDEBAR_RECENT_WINDOW_MS = 24 * 60 * 60 * 1_000
const SIDEBAR_FALLBACK_PREVIEW_LIMIT = 5

function summarizeSubagentRun(run: SubagentRunSnapshot): SubagentRunSummary {
  const { entries, entriesDropped: _entriesDropped, ...rest } = run
  return {
    ...rest,
    entryCount: entries.length,
    recentEntries: run.status === "running" ? entries.slice(-SUBAGENT_RECENT_ENTRY_LIMIT) : [],
  }
}

function projectChatTasksFromState(state: StoreState, chatId: string): ChatTaskProjection {
  return deriveChatTasks(chatId, state.chatTasksByChatId.get(chatId) ?? [])
}

export interface ComputeChatActivityDeps {
  state: StoreState
  activeStatuses: Map<string, KannaStatus>
  workflowRegistry?: Pick<WorkflowRegistry, "snapshot">
  backgroundTasksByChatId?: Map<string, ChatBackgroundTask[]>
  nowMs: number
}

export function computeChatActivity(chatId: string, deps: ComputeChatActivityDeps): ChatActivity {
  const { state, activeStatuses, workflowRegistry, backgroundTasksByChatId, nowMs } = deps

  const runMap = state.subagentRunsByChatId.get(chatId)
  const runs = runMap ? [...runMap.values()] : []
  const agents = runs.filter((r) => r.status === "running").length
  const newestRun = runs.reduce<SubagentRunSnapshot | null>(
    (newest, run) => (newest === null || run.startedAt > newest.startedAt ? run : newest),
    null,
  )
  const lastRunFailure = newestRun?.status === "failed" ? { code: newestRun.error?.code ?? null } : null

  const workflowSummaries = workflowRegistry?.snapshot(chatId) ?? []
  const activeWorkflow = workflowSummaries.find((s) => s.status === "running") ?? null
  const workflow = activeWorkflow
    ? { name: activeWorkflow.workflowName ?? null, agentCount: activeWorkflow.agentCount ?? 0 }
    : null

  const autoContinueEvents = state.autoContinueEventsByChatId.get(chatId) ?? []
  const loopState = deriveLoopState(autoContinueEvents, chatId)
  let loop: ChatActivity["loop"] = null
  if (loopState !== null) {
    const tasks = currentNativeTasks(projectChatTasksFromState(state, chatId))
    loop = { done: tasks.filter((task) => task.status === "completed").length, total: tasks.length }
  }

  const backgroundTasks = backgroundTasksByChatId?.get(chatId)?.length ?? 0

  const cronJobs = deriveCronJobs(autoContinueEvents, chatId, nowMs)
  const activeCron = cronJobs.find((j) => !j.paused) ?? cronJobs[0] ?? null
  const cron = activeCron ? { nextFireAt: activeCron.nextFireAt, paused: activeCron.paused } : null

  const awaitingAnswer = activeStatuses.get(chatId) === "waiting_for_user"

  return { agents, workflow, loop, backgroundTasks, cron, awaitingAnswer, lastRunFailure }
}

export function deriveStatus(chat: ChatRecord, activeStatus?: KannaStatus): KannaStatus {
  if (activeStatus) return activeStatus
  if (chat.lastTurnOutcome === "failed") return "failed"
  return "idle"
}

function getSidebarChatSortTimestamp(chat: ChatRecord) {
  return chat.lastMessageAt ?? chat.createdAt
}

export function canForkChat(
  chat: ChatRecord,
  activeStatuses: Map<string, KannaStatus>,
  drainingChatIds: Set<string>,
) {
  if (!chat.provider) return false
  const hasCurrentProviderToken =
    Boolean(chat.sessionTokensByProvider[chat.provider])
    || (chat.pendingForkSessionToken?.provider === chat.provider
      && Boolean(chat.pendingForkSessionToken.token))
  if (!hasCurrentProviderToken) return false
  if (activeStatuses.has(chat.id)) return false
  if (drainingChatIds.has(chat.id)) return false
  return true
}

function getSidebarChatTimestamp(chat: Pick<SidebarChatRow, "lastMessageAt" | "_creationTime">) {
  return chat.lastMessageAt ?? chat._creationTime
}

function isSidebarChatRecent(chat: Pick<SidebarChatRow, "lastMessageAt" | "_creationTime">, nowMs: number) {
  return Math.max(0, nowMs - getSidebarChatTimestamp(chat)) < SIDEBAR_RECENT_WINDOW_MS
}

function compareSidebarChatRecords(a: ChatRecord, b: ChatRecord) {
  const pinDiff = (b.pinnedAt ?? 0) - (a.pinnedAt ?? 0)
  if (pinDiff !== 0) return pinDiff
  return getSidebarChatSortTimestamp(b) - getSidebarChatSortTimestamp(a)
}

function getSidebarChatBuckets(chats: SidebarChatRow[], nowMs: number) {
  const pinnedChats = chats.filter((chat) => chat.pinnedAt !== undefined)
  const unpinnedChats = chats.filter((chat) => chat.pinnedAt === undefined)
  const recentChats = unpinnedChats.filter((chat) => isSidebarChatRecent(chat, nowMs))
  const previewChats = [
    ...pinnedChats,
    ...(recentChats.length > 0
      ? recentChats
      : unpinnedChats.slice(0, Math.min(SIDEBAR_FALLBACK_PREVIEW_LIMIT, unpinnedChats.length))),
  ]
  const previewChatIds = new Set(previewChats.map((chat) => chat.chatId))

  return {
    previewChats,
    olderChats: chats.filter((chat) => !previewChatIds.has(chat.chatId)),
  }
}

function computeSourceProvider(
  chats: SidebarChatRow[],
  localPath: string,
  discoveredProvidersByPath: Map<string, AgentProvider[]>,
): AgentProvider | null {
  const providerFromHistory = chats.find((c) => c.provider != null)?.provider ?? null
  if (providerFromHistory != null) return providerFromHistory

  const discoveredProviders = discoveredProvidersByPath.get(localPath)
  if (discoveredProviders?.length === 1) return discoveredProviders[0] ?? null
  return null
}

export interface ChatRuntimeView {
  activeStatuses: Map<string, KannaStatus>
  drainingChatIds: Set<string>
  waitStartedAtByChatId: Map<string, number>
  claudeSessionStates: Map<string, ClaudeSessionLifecycleStatus>
  backgroundTasksByChatId: Map<string, ChatBackgroundTask[]>
  nowMs: number
}

function completeRuntimeView(partial: Partial<ChatRuntimeView>): ChatRuntimeView {
  return {
    activeStatuses: partial.activeStatuses ?? new Map(),
    drainingChatIds: partial.drainingChatIds ?? new Set(),
    waitStartedAtByChatId: partial.waitStartedAtByChatId ?? new Map(),
    claudeSessionStates: partial.claudeSessionStates ?? new Map(),
    backgroundTasksByChatId: partial.backgroundTasksByChatId ?? new Map(),
    nowMs: partial.nowMs ?? Date.now(),
  }
}

export function deriveSidebarData(
  state: StoreState,
  partialRuntime: Partial<ChatRuntimeView> = {},
  options?: {
    sidebarProjectOrder?: string[]
    discoveredProvidersByPath?: Map<string, AgentProvider[]>
    workflowRegistry?: Pick<WorkflowRegistry, "snapshot">
    problemChatIds?: ReadonlySet<string>
  }
): SidebarData {
  const { activeStatuses, drainingChatIds, claudeSessionStates, backgroundTasksByChatId, nowMs } =
    completeRuntimeView(partialRuntime)
  const discoveredProvidersByPath = options?.discoveredProvidersByPath ?? new Map<string, AgentProvider[]>()
  const problemChatIds = options?.problemChatIds ?? new Set<string>()
  const activityDeps: ComputeChatActivityDeps = {
    state,
    activeStatuses,
    workflowRegistry: options?.workflowRegistry,
    backgroundTasksByChatId,
    nowMs,
  }
  const chatsByProjectId = new Map<string, ChatRecord[]>()
  const archivedChatsByProjectId = new Map<string, ChatRecord[]>()
  for (const chat of state.chatsById.values()) {
    if (chat.deletedAt) continue
    const targetMap = chat.archivedAt ? archivedChatsByProjectId : chatsByProjectId
    const projectChats = targetMap.get(chat.projectId)
    if (projectChats) {
      projectChats.push(chat)
      continue
    }
    targetMap.set(chat.projectId, [chat])
  }

  const allProjects = [...state.projectsById.values()]
    .filter((project) => !project.deletedAt)
  const unorderedProjects = allProjects
    .sort((a, b) => b.updatedAt - a.updatedAt)
  const projectById = new Map(unorderedProjects.map((project) => [project.id, project]))
  const orderedProjects = (options?.sidebarProjectOrder ?? [])
    .map((projectId) => projectById.get(projectId))
    .filter((project): project is NonNullable<typeof project> => Boolean(project))
  const orderedProjectIds = new Set(orderedProjects.map((project) => project.id))
  const projects = [
    ...orderedProjects,
    ...unorderedProjects.filter((project) => !orderedProjectIds.has(project.id)),
  ]

  function checkoutOf(chat: ChatRecord, projectLocalPath: string): { checkoutPath?: string } {
    const primary = chat.stackBindings?.find((binding) => binding.role === "primary")
    return primary && primary.worktreePath !== projectLocalPath ? { checkoutPath: primary.worktreePath } : {}
  }

  function toSidebarChatRows(project: NonNullable<typeof projects[number]>, projectChats: ChatRecord[]) {
    return projectChats
      .sort(compareSidebarChatRecords)
      .map((chat) => ({
        _id: chat.id,
        _creationTime: chat.createdAt,
        chatId: chat.id,
        title: chat.title,
        status: deriveStatus(chat, activeStatuses.get(chat.id)),
        unread: chat.unread,
        localPath: project.localPath,
        ...checkoutOf(chat, project.localPath),
        provider: chat.provider,
        lastMessageAt: chat.lastMessageAt,
        activity: computeChatActivity(chat.id, activityDeps),
        canFork: canForkChat(chat, activeStatuses, drainingChatIds) || undefined,
        stateEnteredAt: state.chatTimingsByChatId.get(chat.id)?.stateEnteredAt,
        stackId: chat.stackId,
        sessionState: claudeSessionStates.get(chat.id) ?? "cold",
        hasPolicyOverride: chat.policyOverride != null,
        ...(chat.peerInbound != null ? { peerInbound: chat.peerInbound } : {}),
        ...(chat.pinnedAt !== undefined ? { pinnedAt: chat.pinnedAt } : {}),
        ...(problemChatIds.has(chat.id) ? { hasProblem: true } : {}),
      }))
  }

  const allGroups: SidebarProjectGroup[] = projects.map((project) => {
    const chats = toSidebarChatRows(project, chatsByProjectId.get(project.id) ?? [])
    const archivedChats = toSidebarChatRows(project, archivedChatsByProjectId.get(project.id) ?? [])
    const { previewChats, olderChats } = getSidebarChatBuckets(chats, nowMs)

    const sourceProvider = computeSourceProvider(chats, project.localPath, discoveredProvidersByPath)

    return {
      groupKey: project.id,
      localPath: project.localPath,
      chats,
      previewChats,
      olderChats,
      ...(archivedChats.length ? { archivedChats } : {}),
      defaultCollapsed: chats.every((chat) => chat.pinnedAt === undefined && !isSidebarChatRecent(chat, nowMs)),
      ...(project.starredAt != null ? { starredAt: project.starredAt } : {}),
      ...(sourceProvider != null ? { sourceProvider } : {}),
      ...(project.instructions ? { instructions: project.instructions } : {}),
      ...(project.harness ? { harness: project.harness } : {}),
    }
  })

  const starredProjectGroups = allGroups
    .filter((g) => g.starredAt != null)
    .sort((a, b) => {
      const diff = (b.starredAt ?? 0) - (a.starredAt ?? 0)
      if (diff !== 0) return diff
      return a.groupKey.localeCompare(b.groupKey)
    })
  const projectGroups = allGroups.filter((g) => g.starredAt == null)

  const activityByStackId = new Map<string, ChatActivity[]>()
  for (const group of allGroups) {
    for (const chat of group.chats) {
      if (!chat.stackId) continue
      const bucket = activityByStackId.get(chat.stackId)
      if (bucket) bucket.push(chat.activity)
      else activityByStackId.set(chat.stackId, [chat.activity])
    }
  }

  return {
    starredProjectGroups,
    projectGroups,
    stacks: stackSummaries(state, activityByStackId),
  }
}

export function deriveLocalProjectsSnapshot(
  state: StoreState,
  discoveredProjects: Array<{ localPath: string; title: string; modifiedAt: number }>,
  machineName: string,
  homeDir: string,
  folderIdentity: (localPath: string) => string | null,
): LocalProjectsSnapshot {
  const projects = new Map<string, LocalProjectsSnapshot["projects"][number]>()
  const folderKey = (localPath: string): { key: string; presence: { folderMissing?: true } } => {
    const identity = folderIdentity(localPath)
    return identity === null ? { key: localPath, presence: { folderMissing: true } } : { key: identity, presence: {} }
  }

  for (const project of discoveredProjects) {
    const normalizedPath = resolveLocalPath(project.localPath)
    const { key, presence } = folderKey(normalizedPath)
    projects.set(key, {
      localPath: normalizedPath,
      title: project.title,
      source: "discovered",
      lastOpenedAt: project.modifiedAt,
      chatCount: 0,
      ...presence,
    })
  }

  for (const project of [...state.projectsById.values()].filter((entry) => !entry.deletedAt)) {
    const chats = [...state.chatsById.values()].filter((chat) => chat.projectId === project.id && !chat.deletedAt && !chat.archivedAt)
    const lastOpenedAt = chats.reduce(
      (latest, chat) => Math.max(latest, getSidebarChatSortTimestamp(chat)),
      project.updatedAt
    )

    const { key, presence } = folderKey(project.localPath)
    projects.set(key, {
      localPath: project.localPath,
      title: project.title,
      source: "saved",
      lastOpenedAt,
      chatCount: chats.length,
      ...presence,
    })
  }

  return {
    machine: {
      id: "local",
      displayName: machineName,
      platform: process.platform,
      homeDir,
    },
    projects: [...projects.values()].sort((a, b) => (b.lastOpenedAt ?? 0) - (a.lastOpenedAt ?? 0)),
  }
}

export function deriveTimings(
  chat: Pick<ChatRecord, "createdAt">,
  accumulator: ChatTimingState | undefined,
  activeStatus: KannaStatus | undefined,
  waitStartedAt: number | undefined,
  nowMs: number,
): ChatStateTimings {
  const cumulativeMs = {
    idle: 0,
    starting: 0,
    running: 0,
    waiting_for_user: 0,
    failed: 0,
  }

  if (!accumulator) {
    const idleSegment = Math.max(0, nowMs - chat.createdAt)
    cumulativeMs.idle = idleSegment
    return {
      activeSessionStartedAt: chat.createdAt,
      chatCreatedAt: chat.createdAt,
      stateEnteredAt: chat.createdAt,
      lastTurnDurationMs: null,
      derivedAtMs: nowMs,
      cumulativeMs,
    }
  }

  cumulativeMs.idle = accumulator.cumulativeMs.idle
  cumulativeMs.starting = accumulator.cumulativeMs.starting
  cumulativeMs.running = accumulator.cumulativeMs.running
  cumulativeMs.failed = accumulator.cumulativeMs.failed

  const openSegmentMs = Math.max(0, nowMs - accumulator.stateEnteredAt)

  let stateEnteredAt = accumulator.stateEnteredAt

  if (activeStatus === "waiting_for_user" && waitStartedAt != null) {
    const preWaitMs = Math.max(0, waitStartedAt - accumulator.stateEnteredAt)
    cumulativeMs[accumulator.status] += preWaitMs
    cumulativeMs.waiting_for_user += Math.max(0, nowMs - waitStartedAt)
    stateEnteredAt = waitStartedAt
  } else {
    cumulativeMs[accumulator.status] += openSegmentMs
  }

  return {
    activeSessionStartedAt: accumulator.activeSessionStartedAt,
    chatCreatedAt: chat.createdAt,
    stateEnteredAt,
    lastTurnDurationMs: accumulator.lastTurnDurationMs,
    derivedAtMs: nowMs,
    cumulativeMs,
  }
}

const EMPTY_BACKGROUND_TASKS: ChatBackgroundTask[] = []

export function subagentBackgroundTasks(state: StoreState, chatId: string): ChatBackgroundTask[] {
  const runs = state.subagentRunsByChatId.get(chatId)
  if (!runs) return []
  return [...runs.values()]
    .filter((run) => run.status === "running" && run.parentRunId === null)
    .sort((a, b) => a.startedAt - b.startedAt || a.runId.localeCompare(b.runId))
    .map((run) => ({
      id: run.runId,
      taskType: "subagent",
      description: run.label ?? run.subagentName,
      startedAt: run.startedAt,
      hasOutput: false,
    }))
}

function chatBackgroundTasks(
  state: StoreState,
  chatId: string,
  sdkTasks: ChatBackgroundTask[] | undefined,
): ChatBackgroundTask[] {
  const subagentTasks = subagentBackgroundTasks(state, chatId)
  if (subagentTasks.length === 0) return sdkTasks ?? EMPTY_BACKGROUND_TASKS
  return [...(sdkTasks ?? []), ...subagentTasks]
}

export interface ProviderCatalogSources {
  customModels: readonly CustomModelEntry[]
  customProviders: readonly CustomProviderPublic[]
}

const EMPTY_CATALOG_SOURCES: ProviderCatalogSources = { customModels: [], customProviders: [] }

export function catalogSourcesOf(
  settings: { customModels?: readonly CustomModelEntry[]; customProviders?: readonly CustomProviderPublic[] },
): ProviderCatalogSources {
  return { customModels: settings.customModels ?? [], customProviders: settings.customProviders ?? [] }
}

export function providerCatalogOf(sources: ProviderCatalogSources): ProviderCatalogEntry[] {
  return withCustomProviders(
    mergeCustomModels([...SERVER_PROVIDERS], sources.customModels),
    sources.customProviders,
  )
}

export interface ChatSnapshotSources {
  getMessages: (chatId: string) => Pick<ChatSnapshot, "messages" | "history">
  getTunnelEvents: (chatId: string) => readonly CloudflareTunnelEvent[]
  catalogSources?: ProviderCatalogSources
}

export function deriveChatSnapshot(
  state: StoreState,
  chatId: string,
  sources: ChatSnapshotSources,
  partialRuntime: Partial<ChatRuntimeView> = {},
): ChatSnapshot | null {
  const {
    activeStatuses,
    drainingChatIds,
    waitStartedAtByChatId,
    claudeSessionStates,
    backgroundTasksByChatId,
    nowMs,
  } = completeRuntimeView(partialRuntime)
  const { getMessages, getTunnelEvents, catalogSources = EMPTY_CATALOG_SOURCES } = sources
  const chat = liveRecord(state.chatsById, chatId)
  if (!chat) return null
  const project = liveRecord(state.projectsById, chat.projectId)
  if (!project) return null

  const runtime: ChatRuntime = {
    chatId: chat.id,
    projectId: project.id,
    localPath: resolveSpawnPaths(chat, project.localPath).cwd,
    title: chat.title,
    status: deriveStatus(chat, activeStatuses.get(chat.id)),
    isDraining: drainingChatIds.has(chat.id),
    provider: chat.provider,
    planMode: chat.planMode,
    sessionTokensByProvider: { ...chat.sessionTokensByProvider },
    timings: deriveTimings(
      chat,
      state.chatTimingsByChatId.get(chat.id),
      activeStatuses.get(chat.id),
      waitStartedAtByChatId.get(chat.id),
      nowMs,
    ),
    policyOverride: chat.policyOverride ?? null,
    sessionState: claudeSessionStates.get(chat.id) ?? "cold",
    backgroundTasks: chatBackgroundTasks(state, chat.id, backgroundTasksByChatId.get(chat.id)),
  }

  const transcript = getMessages(chat.id)
  const autoContinueEvents = state.autoContinueEventsByChatId.get(chat.id) ?? []
  const { schedules, liveScheduleId } = deriveChatSchedules(autoContinueEvents, chat.id)
  const { tunnels, liveTunnelId } = deriveChatTunnels(getTunnelEvents(chat.id), chat.id)

  const resolvedBindings = chat.stackBindings && chat.stackBindings.length > 0
    ? resolveStackProjects(chat, (id) => {
        const project = state.projectsById.get(id)
        return project ? { title: project.title, active: !project.deletedAt } : undefined
      })
    : undefined

  const subagentRunsMap = state.subagentRunsByChatId.get(chat.id)
  const subagentRuns: ChatSnapshot["subagentRuns"] = subagentRunsMap
    ? Object.fromEntries(
        Array.from(subagentRunsMap.entries(), ([id, run]) => [id, summarizeSubagentRun(run)]),
      )
    : {}

  const loopState = deriveLoopState(autoContinueEvents, chat.id)
  const liveSchedule = liveScheduleId ? schedules[liveScheduleId] : undefined
  const rateLimit: LoopRateLimitInfo | null =
    liveSchedule
    && (liveSchedule.state === "proposed" || liveSchedule.state === "scheduled")
    && liveSchedule.resetAt != null
      ? {
          scheduleId: liveSchedule.scheduleId,
          resetAt: liveSchedule.resetAt,
          tz: liveSchedule.tz ?? "system",
          scheduled: liveSchedule.state === "scheduled",
        }
      : null
  const chatTasks = projectChatTasksFromState(state, chat.id)
  const loopProgress = buildLoopProgress({
    chatId: chat.id,
    armed: loopState !== null,
    loopArmedAt: loopState?.armedAt ?? null,
    runs: subagentRunsMap ? [...subagentRunsMap.values()] : [],
    rateLimit,
    tasks: currentNativeTasks(chatTasks),
    legacyUnfinished: unmigratedLegacyTasks(chatTasks).length,
  })
  const derivedCronJobs = deriveCronJobs(autoContinueEvents, chat.id, nowMs).map((job) => ({
    ...job,
    provider: cronJobRunProvider(job, chat.provider),
  }))
  const cronJobs = derivedCronJobs.length > 0 ? derivedCronJobs : EMPTY_CRON_JOBS

  return {
    runtime,
    queuedMessages: (state.queuedMessagesByChatId.get(chat.id) ?? []).map((entry) => ({
      ...entry,
      attachments: [...entry.attachments],
    })),
    messages: transcript.messages,
    history: transcript.history,
    availableProviders: providerCatalogOf(catalogSources),
    schedules,
    liveScheduleId,
    tunnels,
    liveTunnelId,
    subagentRuns,
    loopProgress,
    cronJobs,
    ...(resolvedBindings !== undefined ? { resolvedBindings } : {}),
  }
}

export function stackSummaries(
  state: StoreState,
  activityByStackId: ReadonlyMap<string, ChatActivity[]> = new Map(),
): StackSummary[] {
  return [...state.stacksById.values()]
    .filter((s) => !s.deletedAt)
    .map((s) => {
      const activity = aggregateStackActivity(activityByStackId.get(s.id) ?? [])
      return {
        id: s.id,
        title: s.title,
        projectIds: [...s.projectIds],
        memberCount: s.projectIds.length,
        createdAt: s.createdAt,
        updatedAt: s.updatedAt,
        ...(s.instructions ? { instructions: s.instructions } : {}),
        ...(activity.activeChats > 0 ? { activity } : {}),
      }
    })
}
