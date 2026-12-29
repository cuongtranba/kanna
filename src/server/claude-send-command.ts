
import { LOCAL_ENVIRONMENT_ID } from "#shared/run-environments/settings.ts"
import type { ActiveTurn } from "#server/claude-session-state.ts"
import type { PendingToolSlots } from "#server/pending-tool-slot.ts"
import { recordToolAnswer } from "#server/claude-tool-respond.ts"
import { randomUUID } from "node:crypto"
import type { JsonObject } from "#shared/json.ts"
import { timestamped } from "#shared/transcript-entry.ts"
import { providerUsesSdkSession } from "#shared/provider-model-types.ts"
import type { AgentProvider, AskUserQuestionItem, ChatAttachment, ContextWindowUsageSnapshot, CustomModelEntry, QueuedChatMessage, TranscriptEntry } from "#shared/types.ts"
import { FALLBACK_AGENT_PROVIDER, resolveClaudeApiModelId } from "#shared/types.ts"
import type { ClientCommand } from "#shared/protocol.ts"
import {
  logSendToStartingProfile,
  type SendToStartingProfile,
} from "#server/claude-steer-log.ts"
import type { SendMessageOptions } from "#server/claude-turn-starter-types.ts"
import type { StartTurnForChatArgs } from "#server/claude-turn-starter.ts"
import { MAX_CONSECUTIVE_AUTOCOMPACT_FAILURES, shouldProactivelyCompact } from "#server/proactive-compact.ts"
import {
  codexServiceTierFromModelOptions,
  getServerProviderCatalog,
  providerCompactsNatively,
  normalizeAntigravityModelOptions,
  normalizeClaudeModelOptions,
  normalizeCodexModelOptions,
  normalizeServerModel,
} from "#server/provider-catalog.ts"
import { wrapSteeredMessage } from "#shared/steered-message.ts"
import { isPeerChatOrigin } from "#shared/command-origin.ts"
import { isChatBusy } from "#server/claude-session-state-queries.ts"
import { isTypedRun, runOriginOf, type RunOrigin } from "#shared/run-environments/run-origin.ts"
import type { CronBudgetWatch } from "#server/cron/budget-watch.ts"
import type { ChatWorktrees } from "#server/run-scheduler/chat-worktrees.ts"
import type { LiveRun, NextTurn, RunScheduler, TurnWish } from "#server/run-scheduler/run-scheduler.ts"
import type { ClaudeSessionState, SessionBackgroundTask } from "#server/claude-session-state.ts"
import {
  buildCodexCompactPrompt,
  parseBuiltinCommand,
  type BuiltinCommand,
} from "#shared/builtin-commands.ts"
import type { SlashCommandExpansion } from "#shared/slash-expansion.ts"
import { providerExpandsSlashCommands } from "#shared/types.ts"
import { firstCustomModelId, isConfiguredCustomModel, type CustomProviderPublic } from "#shared/custom-providers.ts"
import { NO_LIVE_MODELS, type ChatProviderPreferences, type LiveModelCatalogs, type ModelOptions } from "#shared/provider-model-types.ts"
import {
  providerDefaultSelection,
  resolveTurnModelSelection,
} from "#shared/turn-model-selection.ts"
import { harnessDefaultSelection, harnessOf, type HarnessProfile } from "#shared/harness-profile.ts"


interface SendCommandStore {
  createChat(projectId: string): Promise<{ id: string }>
  requireChat(chatId: string): { projectId: string; provider: AgentProvider | null; model?: string; modelOptions?: ModelOptions }
  getProject(projectId: string): { harness?: HarnessProfile } | null | undefined
  getChat(chatId: string): { compactFailureCount?: number } | null
  setChatModel(chatId: string, model: string, modelOptions?: ModelOptions, provider?: AgentProvider): Promise<void>
  setChatEnvironment(chatId: string, environmentId: string): Promise<void>
  enqueueMessage(
    chatId: string,
    message: Omit<QueuedChatMessage, "id" | "createdAt"> & Partial<Pick<QueuedChatMessage, "id" | "createdAt">>,
  ): Promise<QueuedChatMessage>
  removeQueuedMessage(chatId: string, queuedMessageId: string): Promise<void>
  getQueuedMessages(chatId: string): readonly QueuedChatMessage[]
  getMessages(chatId: string): readonly TranscriptEntry[]
  getRecentRawEntries(chatId: string, limit: number): readonly TranscriptEntry[]
  getLatestContextWindowUsage(chatId: string): ContextWindowUsageSnapshot | null
  appendMessage(chatId: string, entry: TranscriptEntry): Promise<void>
}

interface ActiveTurnsMap {
  has(chatId: string): boolean
  get(chatId: string): ActiveTurn | undefined
}

interface StartingTurnsMap {
  has(chatId: string): boolean
}

interface ClaudeSessionsMap {
  get(chatId: string): Pick<ClaudeSessionState, "id" | "session" | "acceptsUnansweredQuestions"> & {
    backgroundTasks: ReadonlyMap<string, SessionBackgroundTask>
    backgroundTaskDeadlineAt: number
    backgroundTaskWakeCount: number
    selfWakeActive: boolean
    injectedPromptIds: ReadonlySet<string>
    backgroundTaskWakeSuppressed: boolean
    noteUserSend(maxMs: number, now: number): void
  } | undefined
}

interface AutoResumeByChatMap {
  set(chatId: string, value: boolean): void
}

interface SendCommandAnalytics {
  track(event: string): void
}


export interface SendCommandDeps {
  proactiveCompactEnabled: boolean

  store: SendCommandStore

  activeTurns: ActiveTurnsMap

  startingTurns: StartingTurnsMap

  pendingTools: Pick<PendingToolSlots, "has" | "get" | "take">

  claudeSessions: ClaudeSessionsMap

  resolveBackgroundTaskMaxMs(): number

  autoResumeByChat: AutoResumeByChatMap

  analytics: SendCommandAnalytics

  getAppSettingsSnapshot(): {
    customModels?: readonly CustomModelEntry[]
    customProviders?: readonly CustomProviderPublic[]
    providerDefaults?: ChatProviderPreferences
    liveModels?: LiveModelCatalogs
  }

  stopLoop(chatId: string, reason: "goal_met" | "user_send" | "chat_deleted"): Promise<void>

  emitStateChange(chatId: string): void

  startTurnForChat(args: StartTurnForChatArgs): Promise<void>

  runs: Pick<RunScheduler, "startNow" | "startNext" | "isInLine">

  chatWorktrees: ChatWorktrees | null

  budgetWatch: Pick<CronBudgetWatch, "turnStarted">

  describeTurn(chatId: string, provider: AgentProvider, origin: RunOrigin): LiveRun

  clearChatContext(chatId: string): Promise<void>

  runCronCommand(chatId: string, result: import("#shared/cron/types.ts").CronParseResult, selection?: import("#server/cron/commands.ts").CronModelSelection): Promise<string | null>

  expandSlashCommand(chatId: string, content: string): SlashCommandExpansion | null

  expandMcpSkillCommand(chatId: string, content: string): SlashCommandExpansion | null
}


export function resolveProvider(
  options: SendMessageOptions,
  currentProvider: AgentProvider | null,
): AgentProvider {
  return options.provider ?? currentProvider ?? FALLBACK_AGENT_PROVIDER
}

export interface ProviderSettings {
  model: string
  effort: string | undefined
  serviceTier: "fast" | undefined
  planMode: boolean
}

export function getProviderSettings(
  provider: AgentProvider,
  options: SendMessageOptions,
  customModels: readonly CustomModelEntry[],
  customProviders: readonly CustomProviderPublic[] = [],
  liveModels: LiveModelCatalogs = NO_LIVE_MODELS,
): ProviderSettings {
  const catalog = getServerProviderCatalog(provider)

  if (provider === "claude") {
    const model = normalizeServerModel(provider, options.model, customModels, liveModels)
    const modelOptions = normalizeClaudeModelOptions(model, options.modelOptions, options.effort, customModels)
    return {
      model: resolveClaudeApiModelId(model, modelOptions.contextWindow),
      effort: modelOptions.reasoningEffort,
      serviceTier: undefined,
      planMode: catalog.supportsPlanMode ? Boolean(options.planMode) : false,
    }
  }

  if (provider === "openrouter") {
    return {
      model: options.model?.trim() || catalog.defaultModel,
      effort: undefined,
      serviceTier: undefined,
      planMode: catalog.supportsPlanMode ? Boolean(options.planMode) : false,
    }
  }

  if (provider === "custom") {
    const requested = options.model?.trim() ?? ""
    const model = isConfiguredCustomModel(customProviders, requested) ? requested : firstCustomModelId(customProviders)
    if (!model) throw new Error("No custom endpoint is configured — add one in Settings → Custom endpoints")
    return {
      model,
      effort: undefined,
      serviceTier: undefined,
      planMode: catalog.supportsPlanMode ? Boolean(options.planMode) : false,
    }
  }

  if (provider === "antigravity") {
    const modelOptions = normalizeAntigravityModelOptions(options.modelOptions, options.effort)
    return {
      model: normalizeServerModel(provider, options.model, customModels),
      effort: modelOptions.reasoningEffort,
      serviceTier: undefined,
      planMode: catalog.supportsPlanMode ? Boolean(options.planMode) : false,
    }
  }

  const modelOptions = normalizeCodexModelOptions(options.modelOptions, options.effort)
  return {
    model: normalizeServerModel(provider, options.model, customModels, liveModels),
    effort: modelOptions.reasoningEffort,
    serviceTier: codexServiceTierFromModelOptions(modelOptions),
    planMode: catalog.supportsPlanMode ? Boolean(options.planMode) : false,
  }
}


export function resolveTurnProviderSettings(
  deps: SendCommandDeps,
  chatId: string,
  provider: AgentProvider,
  options: SendMessageOptions,
): ProviderSettings {
  const snapshot = deps.getAppSettingsSnapshot()
  const chat = deps.store.requireChat(chatId)
  const selection = resolveTurnModelSelection([
    { model: options.model, modelOptions: options.modelOptions },
    { model: chat.model, modelOptions: chat.modelOptions },
    harnessDefaultSelection(harnessOf(deps.store.getProject(chat.projectId)), provider),
    providerDefaultSelection(provider, snapshot.providerDefaults),
  ])
  return getProviderSettings(
    provider,
    { ...options, model: selection.model, modelOptions: selection.modelOptions },
    snapshot.customModels ?? [],
    snapshot.customProviders ?? [],
    snapshot.liveModels,
  )
}

export function shouldInjectProactiveCompact(
  deps: SendCommandDeps,
  chatId: string,
  content: string,
): boolean {
  if (content.trimStart().startsWith("/")) return false
  if (!deps.proactiveCompactEnabled) return false
  const failures = deps.store.getChat(chatId)?.compactFailureCount ?? 0
  if (failures >= MAX_CONSECUTIVE_AUTOCOMPACT_FAILURES) return false
  return shouldProactivelyCompact(deps.store.getLatestContextWindowUsage(chatId))
}

export async function enqueueMessage(
  deps: SendCommandDeps,
  chatId: string,
  content: string,
  attachments: ChatAttachment[],
  options?: SendMessageOptions,
): Promise<QueuedChatMessage> {
  const queued = await deps.store.enqueueMessage(chatId, {
    content,
    attachments,
    provider: options?.provider,
    model: options?.model,
    modelOptions: options?.modelOptions,
    planMode: options?.planMode,
    autoContinue: options?.autoContinue,
    cronRun: options?.cronRun,
    origin: options?.origin,
    ...(options?.clientSendId ? { clientSendId: options.clientSendId } : {}),
    runOrigin: runOriginOf(options ?? {}),
  })
  deps.emitStateChange(chatId)
  return queued
}

export async function runBuiltinCommand(
  deps: SendCommandDeps,
  chatId: string,
  command: BuiltinCommand,
  provider: AgentProvider,
  settings: ProviderSettings,
  runOrigin: RunOrigin,
  onCommitted?: () => Promise<void>,
): Promise<void> {
  if (command.name === "clear") {
    await deps.clearChatContext(chatId)
    await onCommitted?.()
    return
  }

  if (command.name === "cron") {
    await deps.runCronCommand(chatId, command.result, { provider, model: settings.model })
    await onCommitted?.()
    return
  }

  const cliPassthrough = providerCompactsNatively(provider)
  const cliCommand = command.instructions ? `/compact ${command.instructions}` : "/compact"
  await deps.startTurnForChat({
    chatId,
    provider,
    content: cliPassthrough ? cliCommand : buildCodexCompactPrompt(command.instructions),
    attachments: [],
    model: settings.model,
    effort: settings.effort,
    serviceTier: settings.serviceTier,
    planMode: false,
    appendUserPrompt: false,
    onTurnRecorded: onCommitted,
    runOrigin,
    compactionTurn: cliPassthrough ? "user" : "codex_summary",
  })
}

function resolveSlashExpansion(
  deps: SendCommandDeps,
  chatId: string,
  provider: AgentProvider,
  content: string,
): SlashCommandExpansion | null {
  const mcpExpansion = deps.expandMcpSkillCommand(chatId, content)
  if (mcpExpansion) return mcpExpansion
  if (providerExpandsSlashCommands(provider)) return null
  return deps.expandSlashCommand(chatId, content)
}

function expansionTurnArgs(
  expansion: SlashCommandExpansion | null,
): Pick<StartTurnForChatArgs, "promptOverride" | "expandedCommand"> {
  if (!expansion) return {}
  return {
    promptOverride: expansion.prompt,
    expandedCommand: { name: expansion.name, kind: expansion.kind },
  }
}

export function isPromptAlreadyAppended(
  messages: readonly TranscriptEntry[],
  queuedMessage: QueuedChatMessage,
): boolean {
  const last = messages[messages.length - 1]
  if (last?.kind !== "user_prompt") return false
  if (queuedMessage.autoContinue) {
    return last.autoContinue?.scheduleId === queuedMessage.autoContinue.scheduleId
  }
  return last.content === queuedMessage.content
}

function builtinOfQueued(message: QueuedChatMessage, steered: boolean): BuiltinCommand | null {
  return steered || isPeerChatOrigin(message.origin) ? null : parseBuiltinCommand(message.content)
}

function runsAnAgent(builtin: BuiltinCommand | null): boolean {
  return builtin === null || builtin.name === "compact"
}

export function nextQueuedTurn(deps: SendCommandDeps, chatId: string, wish: TurnWish): NextTurn | null {
  if (isChatBusy(deps, chatId)) return null
  const queue = deps.store.getQueuedMessages(chatId)
  const message = queue.find((queued) => queued.id === wish.messageId)
    ?? queue.find((queued) => isTypedRun(runOriginOf(queued)))
    ?? queue[0]
  if (!message) return null
  const steered = wish.steered === true && message.id === wish.messageId
  return {
    run: runsAnAgent(builtinOfQueued(message, steered))
      ? deps.describeTurn(chatId, resolveProvider(message, deps.store.requireChat(chatId).provider), runOriginOf(message))
      : null,
    start: () => dequeueAndStartQueuedMessage(deps, chatId, message, { steered, replay: wish.replay }),
  }
}

export async function dequeueAndStartQueuedMessage(
  deps: SendCommandDeps,
  chatId: string,
  queuedMessage: QueuedChatMessage,
  options?: { steered?: boolean; replay?: boolean },
): Promise<void> {
  const release = () => deps.store.removeQueuedMessage(chatId, queuedMessage.id)
  const chat = deps.store.requireChat(chatId)

  const provider = resolveProvider(queuedMessage, chat.provider)
  const settings = resolveTurnProviderSettings(deps, chatId, provider, queuedMessage)

  if (queuedMessage.cronRun) deps.budgetWatch.turnStarted(queuedMessage.cronRun.runId)
  const steered = options?.steered === true
  const runOrigin = runOriginOf(queuedMessage)
  const builtin = builtinOfQueued(queuedMessage, steered)
  if (builtin) {
    await runBuiltinCommand(deps, chatId, builtin, provider, settings, runOrigin, release)
    await maybeStartNextQueuedMessage(deps, chatId)
    return
  }

  const isRateLimitFallback = queuedMessage.autoContinue !== undefined
    && queuedMessage.content === "continue"
  const alreadyAppended = options?.replay === true
    && !options.steered
    && isPromptAlreadyAppended(deps.store.getRecentRawEntries(chatId, 1), queuedMessage)

  const expansion = steered || isPeerChatOrigin(queuedMessage.origin)
    ? null
    : resolveSlashExpansion(deps, chatId, provider, queuedMessage.content)

  await deps.startTurnForChat({
    chatId,
    provider,
    content: options?.steered ? wrapSteeredMessage(queuedMessage.content) : queuedMessage.content,
    ...expansionTurnArgs(expansion),
    attachments: queuedMessage.attachments,
    model: settings.model,
    effort: settings.effort,
    serviceTier: settings.serviceTier,
    planMode: settings.planMode,
    appendUserPrompt: !isRateLimitFallback && !alreadyAppended,
    steered: options?.steered,
    autoContinue: queuedMessage.autoContinue,
    cronRun: queuedMessage.cronRun,
    origin: queuedMessage.origin,
    clientSendId: queuedMessage.clientSendId,
    runOrigin,
    onTurnRecorded: release,
  })
}

export async function maybeStartNextQueuedMessage(
  deps: SendCommandDeps,
  chatId: string,
  options?: { replay?: boolean },
): Promise<boolean> {
  if (isChatBusy(deps, chatId)) return false
  const next = deps.store.getQueuedMessages(chatId)[0]
  if (!next) return false
  await deps.chatWorktrees?.prepare(chatId, runOriginOf(next))
  return deps.runs.startNext(chatId, options)
}

export async function deliverPrompt(
  deps: SendCommandDeps,
  chatId: string,
  content: string,
  attachments: ChatAttachment[],
  options?: SendMessageOptions,
): Promise<QueuedChatMessage> {
  const queued = await enqueueMessage(deps, chatId, content, attachments, options)
  await maybeStartNextQueuedMessage(deps, chatId)
  return queued
}

const REPLIED_IN_CHAT_ANSWER = "The user replied in the chat instead of answering here. Read their next message and continue from it."

function repliedInChatResult(questions: readonly AskUserQuestionItem[]): JsonObject {
  return {
    answers: Object.fromEntries(questions.map(({ question }) => [question, [REPLIED_IN_CHAT_ANSWER]])),
    annotations: Object.fromEntries(questions.map(({ question }) => [question, { unanswered: "replied_in_chat" }])),
  }
}

async function replyAnswersParkedQuestion(
  deps: SendCommandDeps,
  chatId: string,
  command: Extract<ClientCommand, { type: "chat.send" }>,
): Promise<boolean> {
  if (deps.startingTurns.has(chatId) || deps.store.getQueuedMessages(chatId).length > 0) return false
  if ((command.attachments?.length ?? 0) > 0 || isPeerChatOrigin(command.origin)) return false
  if (command.content.trimStart().startsWith("/")) return false
  const parked = deps.pendingTools.get(chatId)
  if (parked?.tool.toolKind !== "ask_user_question" || !providerUsesSdkSession(parked.provider)) return false
  const session = deps.claudeSessions.get(chatId)
  const active = deps.activeTurns.get(chatId)
  if (!session?.acceptsUnansweredQuestions() || active?.sessionId !== session.id || active.cancelRequested) return false
  if (!session.session.injectPrompt?.(randomUUID(), command.content)) return false

  deps.pendingTools.take(chatId, parked.toolUseId, "replied_in_chat")
  const result = repliedInChatResult(parked.tool.input.questions)
  await recordToolAnswer(deps, chatId, parked.toolUseId, result)
  await deps.store.appendMessage(chatId, timestamped({
    kind: "user_prompt",
    content: command.content,
    attachments: [],
    origin: command.origin,
    ...(command.clientSendId ? { clientSendId: command.clientSendId } : {}),
  }))
  parked.resolve(result)
  deps.emitStateChange(chatId)
  return true
}

function queueOptionsOf(command: Extract<ClientCommand, { type: "chat.send" }>, runOrigin: RunOrigin): SendMessageOptions {
  return {
    provider: command.provider,
    model: command.model,
    modelOptions: command.modelOptions,
    effort: command.effort,
    planMode: command.planMode,
    origin: command.origin,
    clientSendId: command.clientSendId,
    runOrigin,
  }
}

export async function sendCommand(
  deps: SendCommandDeps,
  command: Extract<ClientCommand, { type: "chat.send" }>,
  sentBy?: RunOrigin,
): Promise<{ chatId: string; queuedMessageId?: string; queued?: true }> {
  const profile: SendToStartingProfile | null = command.clientTraceId
    ? { traceId: command.clientTraceId, startedAt: performance.now() }
    : null
  let chatId = command.chatId
  const runOrigin = sentBy ?? runOriginOf(command)

  const existingClaudeSession = chatId ? deps.claudeSessions.get(chatId) : undefined
  existingClaudeSession?.noteUserSend(deps.resolveBackgroundTaskMaxMs(), Date.now())

  if (chatId) await deps.stopLoop(chatId, "user_send")

  logSendToStartingProfile(profile, "chat_send.received", {
    existingChatId: command.chatId ?? null,
    projectId: command.projectId ?? null,
  })

  if (!chatId) {
    if (!command.projectId) {
      throw new Error("Missing projectId for new chat")
    }
    const created = await deps.store.createChat(command.projectId)
    chatId = created.id
    deps.analytics.track("chat_created")
    logSendToStartingProfile(profile, "chat_send.chat_created", {
      chatId,
      projectId: command.projectId,
    })
  }

  if (typeof command.autoResumeOnRateLimit === "boolean" && chatId) {
    deps.autoResumeByChat.set(chatId, command.autoResumeOnRateLimit)
  }

  if (command.model) {
    const modelProvider = resolveProvider(command, deps.store.requireChat(chatId).provider)
    await deps.store.setChatModel(chatId, command.model, command.modelOptions, modelProvider)
  }

  if (command.environmentId !== undefined) await deps.store.setChatEnvironment(chatId, command.environmentId)
  if (!isChatBusy(deps, chatId)) await deps.chatWorktrees?.prepare(chatId, runOrigin)

  const targetChatId = chatId
  const enqueue = async () => {
    const queued = await enqueueMessage(deps, targetChatId, command.content, command.attachments ?? [], queueOptionsOf(command, runOrigin))
    return { chatId: targetChatId, queuedMessageId: queued.id, queued: true as const }
  }

  if (isChatBusy(deps, chatId)) {
    deps.analytics.track("message_sent")
    if (await replyAnswersParkedQuestion(deps, chatId, command)) return { chatId }
    const queued = await enqueue()
    await maybeStartNextQueuedMessage(deps, chatId)
    return queued
  }

  const provider = resolveProvider(command, deps.store.requireChat(chatId).provider)
  const settings = resolveTurnProviderSettings(deps, chatId, provider, command)
  deps.analytics.track("message_sent")

  const builtin = parseBuiltinCommand(command.content)
  if (builtin && !runsAnAgent(builtin)) {
    await runBuiltinCommand(deps, chatId, builtin, provider, settings, runOrigin)
    return { chatId }
  }

  const run = deps.describeTurn(chatId, provider, runOrigin)
  let queuedBehindCompaction: { chatId: string; queuedMessageId: string; queued: true } | null = null
  const started = !deps.runs.isInLine(chatId) && await deps.runs.startNow(run, async () => {
    if (builtin) {
      await runBuiltinCommand(deps, targetChatId, builtin, provider, settings, runOrigin)
      return
    }
    if (provider === "claude" && run.environmentId === LOCAL_ENVIRONMENT_ID && shouldInjectProactiveCompact(deps, targetChatId, command.content)) {
      queuedBehindCompaction = await enqueue()
      await deps.startTurnForChat({
        chatId: targetChatId,
        provider,
        content: "/compact",
        attachments: [],
        model: settings.model,
        effort: settings.effort,
        serviceTier: settings.serviceTier,
        planMode: settings.planMode,
        appendUserPrompt: false,
        profile,
        runOrigin,
        compactionTurn: "proactive",
      })
      logSendToStartingProfile(profile, "chat_send.proactive_compact_injected", {
        chatId: targetChatId,
        provider,
        model: settings.model,
        queuedUserMessageId: queuedBehindCompaction.queuedMessageId,
      })
      return
    }

    const expansion = resolveSlashExpansion(deps, targetChatId, provider, command.content)
    await deps.startTurnForChat({
      chatId: targetChatId,
      provider,
      content: command.content,
      ...expansionTurnArgs(expansion),
      attachments: command.attachments ?? [],
      model: settings.model,
      effort: settings.effort,
      serviceTier: settings.serviceTier,
      planMode: settings.planMode,
      appendUserPrompt: true,
      origin: command.origin,
      clientSendId: command.clientSendId,
      runOrigin,
      profile,
    })
    logSendToStartingProfile(profile, "chat_send.ready_for_ack", {
      chatId: targetChatId,
      provider,
      model: settings.model,
    })
  })
  if (started) return queuedBehindCompaction ?? { chatId }

  const queued = await enqueue()
  await deps.runs.startNext(chatId)
  return queued
}
