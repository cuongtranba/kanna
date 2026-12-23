import { type LoopTaskPort, type SetupLoopHandlerResult } from "#server/kanna-mcp.ts"
import { unmigratedLegacyTasks } from "#shared/chat-tasks/read-model.ts"
import { renderLegacyTaskMigrationPrompt } from "#shared/chat-tasks/legacy-migration.ts"
import { claudeTaskListId } from "#shared/chat-tasks/types.ts"
import { chatToolEventObserver, PendingToolSlots } from "#server/pending-tool-slot.ts"
import type { LoopSetupInput } from "#server/loop-template.ts"
import type {
  ChatAttachment,
  ChatBackgroundTask,
  LlmProviderSnapshot,
  McpOAuthState,
  PendingToolSnapshot,
  QueuedChatMessage,
  Subagent,
} from "#shared/types.ts"
import type { ClientCommand } from "#shared/protocol.ts"
import { EventStore, type TurnOutcome } from "#server/event-store.ts"
import type { AnalyticsReporter } from "#server/analytics.ts"
import { NoopAnalyticsReporter } from "#server/analytics.ts"
import { CodexAppServerManager } from "#server/codex-app-server.ts"
import { AntigravityAcpManager } from "#server/antigravity-acp.ts"
import { type GenerateChatTitleResult, generateTitleForChatDetailed } from "#server/generate-title.ts"
import { QuickResponseAdapter } from "#server/quick-response.ts"
import type { HarnessTurn } from "#server/harness-types.ts"
import { startClaudeSession } from "#server/claude-session-start.ts"
import { DEFAULT_AGENT_RUNTIME_CONFIG, resolveClaudeSessionLifecycle } from "#server/agent-runtime-config.ts"
import { readLlmProviderSnapshot } from "#server/llm-provider.ts"
import type { ChatAutomationEvent } from "#server/auto-continue/events.ts"
import { ClaudeLimitDetector, type LimitDetector } from "#server/auto-continue/limit-detector.ts"
import { ClaudeAuthErrorDetector } from "#server/auto-continue/auth-error-detector.ts"
import type { ScheduleManager } from "#server/auto-continue/schedule-manager.ts"
import type { LoopState } from "#server/auto-continue/read-model.ts"
import type { TunnelGateway } from "#server/cloudflare-tunnel/gateway.ts"
import { OAuthTokenPool } from "#server/oauth-pool/oauth-token-pool.ts"
import { SubagentOrchestrator, type BackgroundRunOutcome } from "#server/subagent-orchestrator.ts"
import {
  buildSubagentProviderRunForChat as buildSubagentProviderRunForChatFn,
  type SubagentWiringDeps,
} from "#server/claude-subagent-wiring.ts"
import type { ToolCallbackService } from "#server/tool-callback.ts"
import type { ChatPermissionPolicy } from "#shared/permission-policy.ts"
import { POLICY_DEFAULT } from "#shared/permission-policy.ts"
import {
  type ClaudeSessionConfigHelpersDeps,
  getEnabledCustomMcpServers as getEnabledCustomMcpServersFn,
  buildOAuthBearers as buildOAuthBearersFn,
  resolveChatPolicy as resolveChatPolicyFn,
} from "#server/claude-session-config-helpers.ts"
import { toError } from "#shared/errors.ts"
import type { JsonValue } from "#shared/json.ts"
import {
  buildBackgroundTaskWakePrompt,
  buildBackgroundTasksAbandonedMessage,
} from "#server/claude-prompt-helpers.ts"
import { appendTurnError } from "#server/claude-turn-outcome.ts"
import { log } from "#shared/log.ts"
import type { SendToStartingProfile } from "#server/claude-steer-log.ts"
import type { SendMessageOptions, StartTurnForChatArgs } from "#server/claude-turn-starter-types.ts"
import type { ActiveTurn, ClaudeSessionState, StartingTurn } from "#server/claude-session-state.ts"
import { createMidTurnDelivery, type MidTurnDelivery } from "#server/peer-messaging/mid-turn-delivery.ts"
import { DetachedWork } from "#server/detached-work.ts"
import { runClaudeSession as runClaudeSessionLoop, type RunClaudeSessionDeps } from "#server/claude-session-runner.ts"
import {
  startTurnForChat as startTurnForChatFn,
  type StartTurnDeps,
} from "#server/claude-turn-starter.ts"
import { runTurn as runTurnFn, type RunTurnDeps } from "#server/claude-turn-runner.ts"
import { spawnClaudeTurn, type SpawnClaudeTurnArgs, type SpawnClaudeTurnDeps } from "#server/claude-session-spawner.ts"
import type { CompactionEvent } from "#server/claude-session-start.ts"
import { buildCompactSummaryEntry, recordCompactionStarted } from "#server/compaction.ts"
import {
  resolveClaudeIdleMs as resolveClaudeIdleMsFn,
  hasLiveWorkflow as hasLiveWorkflowFn,
  closeClaudeSession as closeClaudeSessionFn,
  maybeRegisterSdkWorkflowsDir as maybeRegisterSdkWorkflowsDirFn,
  enforceClaudeSessionBudget as enforceClaudeSessionBudgetFn,
  buildPoolUnavailableMessage as buildPoolUnavailableMessageFn,
  type SessionLifecycleDeps,
} from "#server/claude-session-lifecycle.ts"
import {
  handleLimitDetection as handleLimitDetectionFn,
  handleLimitDetectionWithoutPool,
  handleAuthFailure as handleAuthFailureFn,
  type SessionErrorHandlerDeps,
  type TokenRotationDedupeEntry,
} from "#server/claude-session-error-handler.ts"
import {
  resolveAutoResumeFor as resolveAutoResumeForFn,
  emitAutoContinueEvent as emitAutoContinueEventFn,
  fireAutoContinue as fireAutoContinueFn,
  acceptAutoContinue as acceptAutoContinueFn,
  rescheduleAutoContinue as rescheduleAutoContinueFn,
  cancelAutoContinue as cancelAutoContinueFn,
  type AutoContinueCommandDeps,
} from "#server/claude-autocontinue-commands.ts"
import {
  deliverSubagentToMain as deliverSubagentToMainFn,
  setupLoop as setupLoopFn,
  isLoopArmed as isLoopArmedFn,
  stopLoop as stopLoopFn,
  listLiveSchedules as listLiveSchedulesFn,
  toArmedLoopInfo,
  type LoopCommandDeps,
} from "#server/claude-loop-commands.ts"
import { handleFailedLoopTurn, recoverArmedLoopWakes as recoverArmedLoopWakesFn, resumeLoop as resumeLoopFn, type ResumeLoopResult } from "#server/loop-wake-recovery.ts"
import {
  runCronCommand as runCronCommandFn,
  disarmCronJobsForChat as disarmCronJobsForChatFn,
  type CronCommandDeps,
} from "#server/cron/commands.ts"
import { parseCronCommand } from "#shared/cron/parse-command.ts"
import {
  fireCronJob as fireCronJobFn,
  recordCronTurnOutcome as recordCronTurnOutcomeFn,
  reconcileCronRunsAtBoot as reconcileCronRunsAtBootFn,
  type CronFireDeps,
} from "#server/cron/fire.ts"
import { CronSkipCoalescer } from "#server/cron/skip-coalescer.ts"
import { createCronBudgetWatch } from "#server/cron/budget-watch.ts"
import {
  cancelChat as cancelChatFn,
  type CancelHandlerDeps,
} from "#server/claude-cancel-handler.ts"
import {
  stopDraining as stopDrainingFn,
  closeChat as closeChatFn,
  steer as steerFn,
  dequeue as dequeueFn,
  forkChat as forkChatFn,
  generateTitleInBackground as generateTitleInBackgroundFn,
  type ChatManagementDeps,
} from "#server/claude-chat-management.ts"
import {
  respondTool as respondToolFn,
  type ToolRespondDeps,
} from "#server/claude-tool-respond.ts"
import {
  sendCommand as sendCommandFn,
  enqueueMessage as enqueueMessageFn,
  deliverPrompt as deliverPromptFn,
  dequeueAndStartQueuedMessage as dequeueAndStartQueuedMessageFn,
  maybeStartNextQueuedMessage as maybeStartNextQueuedMessageFn,
  type SendCommandDeps,
} from "#server/claude-send-command.ts"
import { clearChatContext as clearChatContextFn, type ClearChatContextDeps } from "#server/claude-context-commands.ts"
import {
  rejectPendingResolversForChat as rejectPendingResolversForChatFn,
  rejectPendingResolversForRun as rejectPendingResolversForRunFn,
  respondSubagentTool as respondSubagentToolFn,
  cancelSubagentRun as cancelSubagentRunFn,
  type SubagentToolResponseDeps,
} from "#server/claude-subagent-tool-response.ts"
import {
  getActiveStatuses as getActiveStatusesFn,
  getWaitStartedAtByChatId as getWaitStartedAtByChatIdFn,
  getPendingTool as getPendingToolFn,
  getDrainingChatIds as getDrainingChatIdsFn,
  getClaudeSessionStates as getClaudeSessionStatesFn,
  getBackgroundTasksByChatId as getBackgroundTasksByChatIdFn,
  sweepIdleClaudeSessions as sweepIdleClaudeSessionsFn,
  isAnyChatBusy,
  isChatBusy,
  type SessionStateQueryDeps,
} from "#server/claude-session-state-queries.ts"
import { ensureFreshMcpToken } from "#server/mcp-oauth.adapter.ts"
import { realpathAdapter } from "#server/paths-fs.adapter.ts"
import {
  isWorktreeOfSameRepo,
  readOracleScript,
} from "#server/loop-template-io.adapter.ts"
import { currentBranchName, mergeLoopBranch } from "#server/loop-integrate-io.adapter.ts"
import { runVerifyCommand } from "#server/loop-verify-io.adapter.ts"
import { resetClaudeTaskList } from "#server/claude-task-list.adapter.ts"
import { homedir } from "node:os"
import { isClaudeSdkProvider } from "#server/provider-catalog.ts"
import type { TurnEndGuard } from "#server/turn-end-guard.ts"
import { createCoordinatorTurnEndGuards } from "#server/turn-end-guards.ts"
import { createCronRepair, type CronRepair } from "#server/cron/repair.ts"
import { createCronConfirm, type CronConfirm } from "#server/cron/confirm.ts"
import { createModelEscalation, type ModelEscalation } from "#server/model-escalation.ts"
import { resolveChatCwd } from "#server/claude-session-config.ts"
import { createLocalSkillAccess, type LocalSkillAccess } from "#server/skill-invocation.ts"
import { readCatalogFileBody } from "#server/local-catalog-io.adapter.ts"
import { recordTurnTerminalMetrics } from "#server/turn-metrics.ts"
import type {
  AgentCoordinatorArgs,
  ClaudeSessionLifecycleOptions,
} from "#server/agent-coordinator-types.ts"

export class AgentCoordinator {
  readonly store: EventStore
  private readonly onStateChange: (chatId?: string, options?: { immediate?: boolean }) => void
  readonly analytics: AnalyticsReporter
  readonly codexManager: CodexAppServerManager
  readonly antigravityManager: AntigravityAcpManager
  readonly midTurnDelivery: MidTurnDelivery
  readonly generateTitle: (messageContent: string, cwd: string) => Promise<GenerateChatTitleResult>
  readonly startClaudeSessionFn: NonNullable<AgentCoordinatorArgs["startClaudeSession"]>
  reportBackgroundError: ((message: string) => void) | null = null
  private readonly activeTurns = new Map<string, ActiveTurn>()
  private readonly pendingTools = new PendingToolSlots(chatToolEventObserver(() => this.store))
  private readonly startingTurns = new Map<string, StartingTurn>()
  private readonly drainingStreams = new Map<string, { turn: HarnessTurn }>()
  private readonly claudeSessions = new Map<string, ClaudeSessionState>()
  readonly mentionedSubagentIdsByChat = new Map<string, string[]>()
  readonly claudeLimitDetector: LimitDetector
  readonly claudeAuthErrorDetector: ClaudeAuthErrorDetector
  readonly scheduleManager: ScheduleManager | null
  readonly cronScheduler: import("#server/cron/scheduler.ts").CronScheduler | null
  readonly cronSkipCoalescer = new CronSkipCoalescer()
  private readonly cronBudgetWatch = createCronBudgetWatch(this)
  private readonly cronOutcomes = new DetachedWork()
  private readonly sessionRuns = new DetachedWork()
  private readonly unsubscribeTurnTerminal: () => void
  private readonly _cronRepair: CronRepair
  private readonly _cronConfirm: CronConfirm
  private readonly _turnEndGuard: TurnEndGuard
  private readonly _codexTurnEndGuard: TurnEndGuard
  readonly getAutoResumePreference: () => boolean
  readonly getSubagents: () => Subagent[]
  readonly getAppSettingsSnapshot: NonNullable<AgentCoordinatorArgs["getAppSettingsSnapshot"]>
  private readonly subagentOrchestrator: SubagentOrchestrator
  getSubagentOrchestrator(): SubagentOrchestrator {
    return this.subagentOrchestrator
  }
  hasAnyChatBusy(): boolean {
    return isAnyChatBusy(this.sessionStateQueryDeps())
  }
  readonly autoResumeByChat = new Map<string, boolean>()
  readonly endpointFirstEntryTimeoutMs: number
  private readonly proactiveCompactEnabled: boolean
  readonly tokenRotationDedupe = new Map<string, TokenRotationDedupeEntry>()
  readonly tunnelGateway: TunnelGateway | null
  readonly oauthPool: OAuthTokenPool | null
  readonly toolCallback: ToolCallbackService | null
  readonly chatPolicy: ChatPermissionPolicy
  readonly claudeSessionLifecycle: ClaudeSessionLifecycleOptions
  private readonly claudeSessionSweepTimer: ReturnType<typeof setInterval> | null
  readonly workflowRegistry: import("#server/workflow-registry.ts").WorkflowRegistry | null
  readonly boardRegistry: import("#server/board-registry.ts").BoardRegistry | null
  readonly inboxRegistry: import("#server/inbox/inbox-registry.ts").InboxRegistry | null
  readonly beaconRegistry: import("#server/beacon-registry.ts").BeaconRegistry | null
  readonly peerMessenger: import("#server/peer-messaging/peer-messenger.ts").PeerMessenger | null
  readonly chatgpt: import("#server/chatgpt/chatgpt-advisor.ts").ChatGptAdvisor | null
  readonly mcpSkills: import("#server/mcp-skills/mcp-skill-access.ts").McpSkillAccess | null
  readonly getBeacons: () => readonly import("#shared/beacon-config.ts").BeaconConfig[]
  readonly backgroundTaskOutputRegistry: import("#server/background-task-output-registry.ts").BackgroundTaskOutputRegistry | null
  readonly liveBlocks: import("#server/live-block-throttle.ts").LiveBlockHub | null
  readonly subagentTranscriptRegistry: import("#server/subagent-transcript-registry.ts").SubagentTranscriptRegistry | null
  readonly localCatalog: import("#server/local-catalog.ts").LocalCatalogService | null
  readonly cliCommands: import("#server/claude-cli-commands.ts").ClaudeCliCommands | null
  private readonly skillAccess: LocalSkillAccess
  private readonly sessionConfig: ClaudeSessionConfigHelpersDeps
  private readonly sessionLifecycle: SessionLifecycleDeps
  readonly readLlmProvider: () => Promise<LlmProviderSnapshot>
  readonly getCustomProviderCredential: (id: string) => import("#shared/custom-providers.ts").CustomProviderCredential | null
  readonly listOpenRouterModelsFn: (() => Promise<import("#shared/types.ts").OpenRouterModel[]>) | null
  readonly persistOAuthStateFn: ((id: string, oauth: McpOAuthState) => Promise<void>) | null
  readonly subagentPendingResolvers = new Map<
    string,
    { resolve: (v: JsonValue) => void; reject: (e: Error) => void }
  >()

  constructor(args: AgentCoordinatorArgs) {
    this.store = args.store
    this.onStateChange = args.onStateChange
    this.analytics = args.analytics ?? NoopAnalyticsReporter
    this.codexManager = args.codexManager ?? new CodexAppServerManager()
    this.antigravityManager = args.antigravityManager ?? new AntigravityAcpManager()
    this.midTurnDelivery = createMidTurnDelivery({
      store: this.store,
      activeTurns: this.activeTurns,
      claudeSessions: this.claudeSessions,
      steerCodexTurn: (chatId, text, clientUserMessageId) => this.codexManager.steerTurn(chatId, text, clientUserMessageId),
      startNextQueued: async (chatId) => { await this.maybeStartNextQueuedMessage(chatId) },
      after: (delayMs, run) => { setTimeout(run, delayMs) },
      emitStateChange: (chatId) => { this.emitStateChange(chatId) },
    })
    this.generateTitle = args.generateTitle
      ?? ((messageContent, cwd) =>
        generateTitleForChatDetailed(messageContent, cwd, new QuickResponseAdapter({ oauthPool: args.oauthPool })))
    this.startClaudeSessionFn = args.startClaudeSession ?? startClaudeSession
    this.claudeLimitDetector = args.claudeLimitDetector ?? new ClaudeLimitDetector()
    this.claudeAuthErrorDetector = new ClaudeAuthErrorDetector()
    this.scheduleManager = args.scheduleManager ?? null
    const config = args.runtimeConfig ?? DEFAULT_AGENT_RUNTIME_CONFIG
    this.cronScheduler = args.cronScheduler ?? null
    this._cronRepair = createCronRepair({
      escalation: this._buildModelEscalation({
        name: "cron/repair",
        enabled: config.cronRepairEnabled,
        drain: true,
      }),
    })
    this._cronConfirm = createCronConfirm({
      escalation: this._buildModelEscalation({
        name: "cron/confirm",
        enabled: config.cronConfirmEnabled,
        drain: true,
      }),
    })
    const turnEndGuards = createCoordinatorTurnEndGuards({
      genuiDatasets: args.genuiDatasets,
      buildEscalation: (opts) => this._buildModelEscalation(opts),
      mermaidGuardEnabled: config.mermaidGuardEnabled, store: this.store,
    })
    this._turnEndGuard = turnEndGuards.claude
    this._codexTurnEndGuard = turnEndGuards.codex
    const onTurnOutcome = args.onTurnOutcome
    this.unsubscribeTurnTerminal = this.store.subscribeTurnTerminal((chatId, outcome, error) => {
      this.handleTurnTerminal(chatId, outcome, error, onTurnOutcome)
    })
    this.getAutoResumePreference = args.getAutoResumePreference ?? (() => false)
    this.endpointFirstEntryTimeoutMs = config.endpointFirstEntryTimeoutMs
    this.proactiveCompactEnabled = config.proactiveCompactEnabled
    this.getSubagents = args.getSubagents ?? (() => [])
    this.getAppSettingsSnapshot = args.getAppSettingsSnapshot ?? (() => ({}))
    this.readLlmProvider = args.readLlmProvider ?? readLlmProviderSnapshot
    this.getCustomProviderCredential = args.getCustomProviderCredential ?? (() => null)
    this.listOpenRouterModelsFn = args.listOpenRouterModels ?? null
    this.persistOAuthStateFn = args.persistOAuthState ?? null
    this.subagentOrchestrator = new SubagentOrchestrator({
      store: this.store,
      appSettings: { getSnapshot: () => ({ subagents: this.getSubagents() }) },
      startProviderRun: (a) => buildSubagentProviderRunForChatFn(this.subagentWiringDeps(), {
        subagent: a.subagent,
        chatId: a.chatId,
        primer: a.primer,
        userInstruction: a.userInstruction,
        runId: a.runId,
        abortSignal: a.abortSignal,
        depth: a.depth,
        ancestorSubagentIds: a.ancestorSubagentIds,
        parentUserMessageId: a.parentUserMessageId,
      }),
      onRunTerminal: (chatId, runId) => {
        this.rejectPendingResolversForRun(chatId, runId)
        this.emitStateChange(chatId)
      },
      onRunProgress: (chatId) => {
        this.emitStateChange(chatId)
      },
      onBackgroundRunComplete: (chatId, runId, outcome) => {
        void this.deliverSubagentToMain(chatId, runId, outcome)
      },
      redeliverPeerMessage: (chatId, content, origin) => this.peerMessenger?.deliverToChat(chatId, content, origin) ?? Promise.resolve(),
      maxLive: config.subagentMaxLive,
      liveIdleTimeoutMs: config.subagentIdleTimeoutMs,
      runTimeoutMs: (this.getAppSettingsSnapshot().subagentRuntime?.runTimeoutMs
        ?? config.subagentRunTimeoutMs)
        || undefined,
    })
    this.tunnelGateway = args.tunnelGateway ?? null
    this.oauthPool = args.oauthPool ?? null
    this.toolCallback = args.toolCallback ?? null
    this.chatPolicy = args.chatPolicy ?? POLICY_DEFAULT
    this.claudeSessionLifecycle = resolveClaudeSessionLifecycle(args.claudeSessionLifecycle, config.claudeSessionLifecycle)
    this.claudeSessionSweepTimer = this.claudeSessionLifecycle.sweepIntervalMs > 0
      ? setInterval(() => { this.sweepIdleClaudeSessions() }, this.claudeSessionLifecycle.sweepIntervalMs)
      : null
    this.claudeSessionSweepTimer?.unref?.()
    this.workflowRegistry = args.workflowRegistry ?? null
    this.boardRegistry = args.boardRegistry ?? null
    this.inboxRegistry = args.inboxRegistry ?? null
    this.beaconRegistry = args.beaconRegistry ?? null
    this.peerMessenger = args.peerMessenger ?? null
    this.chatgpt = args.chatgpt ?? null
    this.mcpSkills = args.mcpSkills ?? null
    this.getBeacons = args.getBeacons ?? (() => [])
    this.backgroundTaskOutputRegistry = args.backgroundTaskOutputRegistry ?? null
    this.liveBlocks = args.liveBlocks ?? null
    this.subagentTranscriptRegistry = args.subagentTranscriptRegistry ?? null
    this.localCatalog = args.localCatalog ?? null
    this.cliCommands = args.cliCommands ?? null
    this.skillAccess = createLocalSkillAccess(this.localCatalog, (id) => resolveChatCwd(this.store, id), readCatalogFileBody)
    this.sessionConfig = {
      getAppSettingsSnapshot: () => this.getAppSettingsSnapshot(),
      chatPolicy: this.chatPolicy,
      store: this.store,
      ensureFreshToken: (server, opts) => ensureFreshMcpToken(server, opts),
      persistOAuthState: this.persistOAuthStateFn,
    }
    this.sessionLifecycle = {
      getAppSettingsSnapshot: () => this.getAppSettingsSnapshot(),
      defaultIdleMs: this.claudeSessionLifecycle.idleMs,
      defaultMaxResidentSessions: this.claudeSessionLifecycle.maxResidentSessions,
      claudeSessions: this.claudeSessions,
      activeTurns: this.activeTurns,
      startingTurns: this.startingTurns,
      pendingTools: this.pendingTools,
      oauthPool: this.oauthPool,
      workflowRegistry: this.workflowRegistry,
      emitStateChange: (chatId: string) => { this.emitStateChange(chatId) },
      store: this.store,
      homeDir: homedir(),
    }
  }

  private _buildModelEscalation(opts: { name: string; enabled: boolean; drain?: boolean }): ModelEscalation {
    return createModelEscalation({
      name: opts.name,
      enabled: opts.enabled,
      hasQueuedMessage: (chatId) => this.store.getQueuedMessages(chatId).length > 0,
      enqueueMessage: async (chatId, content, options) => {
        await this.enqueueMessage(chatId, content, [], options)
      },
      drainQueue: opts.drain
        ? async (chatId) => {
            await this.maybeStartNextQueuedMessage(chatId)
          }
        : undefined,
    })
  }

  getActiveTurnChatIds(): string[] {
    return [...this.activeTurns.keys()]
  }

  getClaudeSessionMap(): Map<string, ClaudeSessionState> { return this.claudeSessions }
  getActiveTurnMap(): Map<string, ActiveTurn> { return this.activeTurns }
  getPendingToolSlots(): PendingToolSlots { return this.pendingTools }

  setBackgroundErrorReporter(report: ((message: string) => void) | null) {
    this.reportBackgroundError = report
  }

  private handleTurnTerminal(
    chatId: string,
    outcome: TurnOutcome,
    error: string | undefined,
    onTurnOutcome: AgentCoordinatorArgs["onTurnOutcome"],
  ): void {
    onTurnOutcome?.(chatId, outcome)
    const active = this.activeTurns.get(chatId)
    if (active) recordTurnTerminalMetrics(active, outcome, error)
    if (outcome === "failed") void handleFailedLoopTurn(this.loopCommandDeps(), chatId)
    const tag = active?.cronRun
    if (!tag) return
    this.cronOutcomes.track("[kanna/cron] failed to record run outcome:", recordCronTurnOutcomeFn(this.cronFireDeps(), tag, outcome))
  }

  async dispose(gracefulTimeoutMs = 20_000): Promise<void> {
    this.unsubscribeTurnTerminal()
    if (this.claudeSessionSweepTimer) clearInterval(this.claudeSessionSweepTimer)
    this.antigravityManager.stopAll()
    const closedPromises = [...this.claudeSessions.entries()].map(([chatId, session]) => {
      const closed = session.session.closed
      this.closeClaudeSession(chatId, session)
      return closed
    })
    const settling = [...closedPromises, ...this.sessionRuns.inFlight()]
    if (settling.length === 0) return
    const timeout = new Promise<void>((resolve) => setTimeout(resolve, gracefulTimeoutMs))
    await Promise.race([Promise.allSettled(settling), timeout])
  }

  getActiveStatuses() {
    return getActiveStatusesFn(this.sessionStateQueryDeps())
  }

  hasActiveTurn(chatId: string): boolean {
    return this.activeTurns.has(chatId)
  }

  getWaitStartedAtByChatId(): Map<string, number> {
    return getWaitStartedAtByChatIdFn(this.sessionStateQueryDeps())
  }

  getPendingTool(chatId: string): PendingToolSnapshot | null {
    return getPendingToolFn(this.sessionStateQueryDeps(), chatId)
  }

  getDrainingChatIds(): Set<string> {
    return getDrainingChatIdsFn(this.sessionStateQueryDeps())
  }

  getClaudeSessionStates(): Map<string, "warming" | "active" | "idle"> {
    return getClaudeSessionStatesFn(this.sessionStateQueryDeps())
  }

  getBackgroundTasksByChatId(): Map<string, ChatBackgroundTask[]> {
    return getBackgroundTasksByChatIdFn(this.sessionStateQueryDeps())
  }

  get toolCallbackService(): ToolCallbackService | null {
    return this.toolCallback
  }

  emitStateChange(chatId?: string, options?: { immediate?: boolean }) {
    this.onStateChange(chatId, options)
  }

  resolveChatPolicy(chatId: string): ChatPermissionPolicy {
    return resolveChatPolicyFn(this.sessionConfig, chatId)
  }

  private sessionErrorHandlerDeps(): SessionErrorHandlerDeps {
    return {
      tokenRotationDedupe: this.tokenRotationDedupe,
      claudeSessions: this.claudeSessions,
      activeTurns: this.activeTurns,
      oauthPool: this.oauthPool,
      store: this.store,
      resolveAutoResumeFor: (chatId: string) => resolveAutoResumeForFn(this.autoContinueDeps(), chatId),
      emitAutoContinueEvent: (event) => this.emitAutoContinueEvent(event),
      closeClaudeSession: (chatId, session, opts?) =>
        this.closeClaudeSession(chatId, session, opts),
    }
  }

  private autoContinueDeps(): AutoContinueCommandDeps {
    return {
      autoResumeByChat: this.autoResumeByChat,
      getAutoResumePreference: () => this.getAutoResumePreference(),
      store: this.store,
      scheduleManager: this.scheduleManager,
      emitStateChange: (chatId: string) => { this.emitStateChange(chatId) },
      deliverPrompt: (chatId, content, attachments, options) =>
        this.deliverPrompt(chatId, content, attachments, options),
    }
  }

  private loopCommandDeps(): LoopCommandDeps {
    return {
      store: this.store,
      claudeSessions: this.claudeSessions,
      activeTurns: this.activeTurns,
      startingTurns: this.startingTurns,
      pendingTools: this.pendingTools,
      hasLiveWorkflow: (chatId) => hasLiveWorkflowFn(this.sessionLifecycle, chatId),
      getSubagents: () => this.getSubagents(),
      getAppSettingsSnapshot: () => this.getAppSettingsSnapshot(),
      closeClaudeSession: (chatId, session) => this.closeClaudeSession(chatId, session),
      now: () => Date.now(),
      emitAutoContinueEvent: (event) => this.emitAutoContinueEvent(event),
      isWorktreeOfSameRepo,
      currentBranchName,
      runVerifyCommand,
      readOracleScript,
      isLoopArmed: (chatId) => this.isLoopArmed(chatId),
      isChatBusy: (chatId) => isChatBusy(this.sendCommandDeps(), chatId),
      getChatTaskProjection: (chatId) => this.store.getChatTasks(chatId),
    }
  }

  private cronCommandDeps(): CronCommandDeps & { store: EventStore } {
    return {
      store: this.store,
      cronScheduler: this.cronScheduler,
      skipCoalescer: this.cronSkipCoalescer,
      emitStateChange: (chatId) => this.emitStateChange(chatId),
      pushCronJobsUpdate: () => this.onCronJobsChange?.(),
      now: () => Date.now(),
      cronRepair: this._cronRepair,
      cronConfirm: this._cronConfirm,
      resolveChatCwd: (chatId) => resolveChatCwd(this.store, chatId),
    }
  }

  private cronFireDeps(): CronFireDeps {
    return {
      ...this.cronCommandDeps(),
      skipCoalescer: this.cronSkipCoalescer,
      budgetWatch: this.cronBudgetWatch,
      getChatRecord: (chatId) => this.store.getChat(chatId),
      isChatBusy: (chatId) => isChatBusy(this.sendCommandDeps(), chatId),
      holdsBackgroundWork: (chatId) => {
        const session = this.claudeSessions.get(chatId)
        return Object.values(this.store.getSubagentRuns(chatId)).some((run) => run.status === "running")
          || hasLiveWorkflowFn(this.sessionLifecycle, chatId)
          || (session?.isHoldingWork(Date.now()) === true)
      },
      clearChatContext: (chatId) => this.clearChatContext(chatId),
      resetChatTaskList: async (chatId) => {
        if (await resetClaudeTaskList(claudeTaskListId(chatId))) await this.store.recordNativeTaskListReset(chatId)
      },
      createChat: (projectId) => this.store.createChat(projectId),
      enqueueMessage: (chatId, content, attachments, options) =>
        this.enqueueMessage(chatId, content, attachments, options),
      maybeStartNextQueuedMessage: async (chatId) => this.maybeStartNextQueuedMessage(chatId),
      onChatSpawned: this.boardRegistry
        ? (originChatId, spawnedChatId) => {
            const registry = this.boardRegistry!
            for (const card of registry.findCardsByLink("chat", originChatId)) {
              registry.addCardLink(card.id, "chat", spawnedChatId)
            }
          }
        : undefined,
    }
  }

  private cancelHandlerDeps(): CancelHandlerDeps {
    return {
      drainingStreams: this.drainingStreams,
      rejectPendingResolversForChat: (chatId) => this.rejectPendingResolversForChat(chatId),
      cancelChatInOrchestrator: (chatId) => this.getSubagentOrchestrator().cancelChat(chatId),
      activeTurns: this.activeTurns,
      pendingTools: this.pendingTools,
      startingTurns: this.startingTurns,
      store: this.store,
      claudeSessions: this.claudeSessions,
      closeClaudeSession: (chatId, session) => this.closeClaudeSession(chatId, session),
      emitStateChange: (chatId) => this.emitStateChange(chatId),
    }
  }

  private chatManagementDeps(): ChatManagementDeps {
    return {
      activeTurns: this.activeTurns,
      drainingStreams: this.drainingStreams,
      claudeSessions: this.claudeSessions,
      autoResumeByChat: this.autoResumeByChat,
      store: this.store,
      analytics: this.analytics,
      cancel: (chatId, options) => this.cancel(chatId, options),
      closeClaudeSession: (chatId, session, opts) => this.closeClaudeSession(chatId, session, opts),
      emitStateChange: (chatId) => this.emitStateChange(chatId),
      generateTitle: (messageContent, cwd) => this.generateTitle(messageContent, cwd),
      reportBackgroundError: this.reportBackgroundError,
      dequeueAndStartQueuedMessage: (chatId, queuedMessage, options) =>
        this.dequeueAndStartQueuedMessage(chatId, queuedMessage, options),
    }
  }

  private sendCommandDeps(): SendCommandDeps {
    return {
      proactiveCompactEnabled: this.proactiveCompactEnabled,
      store: this.store,
      activeTurns: this.activeTurns,
      startingTurns: this.startingTurns,
      pendingTools: this.pendingTools,
      claudeSessions: this.claudeSessions,
      resolveBackgroundTaskMaxMs: () => this.resolveBackgroundTaskMaxMs(),
      autoResumeByChat: this.autoResumeByChat,
      analytics: this.analytics,
      getAppSettingsSnapshot: () => this.getAppSettingsSnapshot(),
      stopLoop: (chatId, reason) => this.stopLoop(chatId, reason),
      emitStateChange: (chatId) => this.emitStateChange(chatId),
      startTurnForChat: (args) => this.startTurnForChat(args),
      clearChatContext: (chatId) => this.clearChatContext(chatId),
      runCronCommand: (chatId, result, selection) => this.runCronCommand(chatId, result, selection),
      expandSlashCommand: (chatId, content) => this.skillAccess.expandSlashCommand(chatId, content),
      expandMcpSkillCommand: (chatId, content) => this.mcpSkills?.expandSlashCommand(chatId, content) ?? null,
    }
  }

  private subagentWiringDeps(): SubagentWiringDeps {
    return {
      store: this.store,
      startClaudeSessionFn: this.startClaudeSessionFn,
      subagentOrchestrator: this.getSubagentOrchestrator(),
      codexManager: this.codexManager,
      antigravityManager: this.antigravityManager,
      oauthPool: this.oauthPool,
      subagentPendingResolvers: this.subagentPendingResolvers,
      realpath: realpathAdapter,
      getEnabledCustomMcpServers: () => getEnabledCustomMcpServersFn(this.sessionConfig),
      buildOAuthBearers: (servers) => buildOAuthBearersFn(this.sessionConfig, servers),
      resolveChatPolicy: (chatId) => this.resolveChatPolicy(chatId),
      emitStateChange: (chatId) => { this.emitStateChange(chatId) },
      buildPoolUnavailableMessage: (reservedFor, scopeSuffix) =>
        buildPoolUnavailableMessageFn(this.sessionLifecycle, reservedFor, scopeSuffix),
      getAppSettingsSnapshot: () => this.getAppSettingsSnapshot(),
      readLlmProvider: () => this.readLlmProvider(),
      getCustomProviderCredential: (id) => this.getCustomProviderCredential(id),
      getArmedLoop: (chatId) => toArmedLoopInfo(this.isLoopArmed(chatId)),
      peerMessenger: this.peerMessenger ?? undefined,
      chatgpt: this.chatgpt ?? undefined,
      beaconRegistry: this.beaconRegistry ?? undefined,
      getBeacons: this.getBeacons,
      toolCallback: this.toolCallback,
    }
  }

  resolveBackgroundTaskMaxMs(): number {
    return this.claudeSessionLifecycle.backgroundTaskMaxMs
  }

  resolveBackgroundTaskMaxWakes(): number {
    return this.claudeSessionLifecycle.backgroundTaskMaxWakes
  }

  wakeBackgroundTaskSession(
    chatId: string,
    taskIds: string[],
    wakeNumber: number,
    maxWakes: number,
  ): void {
    const prompt = buildBackgroundTaskWakePrompt(taskIds, wakeNumber, maxWakes)
    log.info("[kanna/agent] background-task watchdog wake", { chatId, taskIds, wakeNumber, maxWakes })
    void this.deliverPrompt(chatId, prompt, [], {
      autoContinue: { scheduleId: `bg-task-wake-${wakeNumber}` },
    })
      .catch((error) => {
        const message = toError(error).message
        log.error("[kanna/agent] background-task watchdog wake failed", { chatId, message })
        this.reportBackgroundError?.(`Background-task watchdog wake failed for chat ${chatId}: ${message}`)
      })
  }

  notifyBackgroundTasksAbandoned(chatId: string, taskIds: string[]): void {
    log.warn("[kanna/agent] background task(s) abandoned at session close", { chatId, taskIds })
    void appendTurnError(this.store, chatId, buildBackgroundTasksAbandonedMessage(taskIds))
      .then(() => { this.emitStateChange(chatId) })
      .catch((error) => {
        const message = toError(error).message
        log.error("[kanna/agent] background-task abandonment notice failed", { chatId, message })
      })
  }

  closeClaudeSession(
    chatId: string,
    session: ClaudeSessionState,
    opts?: { keepReservation?: boolean },
  ): void {
    closeClaudeSessionFn(this.sessionLifecycle, chatId, session, opts)
  }

  enforceClaudeSessionBudget(protectedChatId?: string): void {
    enforceClaudeSessionBudgetFn(this.sessionLifecycle, protectedChatId)
  }

  private sweepIdleClaudeSessions(now = Date.now()): void {
    sweepIdleClaudeSessionsFn(this.sessionStateQueryDeps(), now)
  }

  private subagentToolResponseDeps(): SubagentToolResponseDeps {
    return {
      subagentPendingResolvers: this.subagentPendingResolvers,
      store: this.store,
      subagentOrchestrator: this.getSubagentOrchestrator(),
      emitStateChange: (chatId) => { this.emitStateChange(chatId) },
    }
  }

  private toolRespondDeps(): ToolRespondDeps {
    return {
      activeTurns: this.activeTurns,
      pendingTools: this.pendingTools,
      store: this.store,
      emitStateChange: (chatId) => { this.emitStateChange(chatId) },
      cancel: (chatId, options) => this.cancel(chatId, options),
      clearChatContext: (chatId) => this.clearChatContext(chatId),
      startApprovedPlanTurn: async (chatId, prompt) => this.dequeueAndStartQueuedMessage(chatId, await this.enqueueMessage(chatId, prompt, [], { planMode: false })),
    }
  }

  private sessionStateQueryDeps(): SessionStateQueryDeps {
    return {
      activeTurns: this.activeTurns,
      startingTurns: this.startingTurns,
      pendingTools: this.pendingTools,
      claudeSessions: this.claudeSessions,
      drainingStreams: this.drainingStreams,
      isClaudeSdkProvider: (provider) => isClaudeSdkProvider(provider),
      resolveClaudeIdleMs: () => resolveClaudeIdleMsFn(this.sessionLifecycle),
      resolveBackgroundTaskMaxMs: () => this.resolveBackgroundTaskMaxMs(),
      resolveBackgroundTaskMaxWakes: () => this.resolveBackgroundTaskMaxWakes(),
      hasLiveWorkflow: (chatId) => hasLiveWorkflowFn(this.sessionLifecycle, chatId),
      closeClaudeSession: (chatId, session) => { this.closeClaudeSession(chatId, session) },
      emitStateChange: (chatId) => { this.emitStateChange(chatId) },
      wakeBackgroundTaskSession: (chatId, taskIds, wakeNumber, maxWakes) => {
        this.wakeBackgroundTaskSession(chatId, taskIds, wakeNumber, maxWakes)
      },
      notifyBackgroundTasksAbandoned: (chatId, taskIds) => {
        this.notifyBackgroundTasksAbandoned(chatId, taskIds)
      },
    }
  }

  rejectPendingResolversForChat(chatId: string): void {
    rejectPendingResolversForChatFn({ subagentPendingResolvers: this.subagentPendingResolvers }, chatId)
  }

  private rejectPendingResolversForRun(chatId: string, runId: string): void {
    rejectPendingResolversForRunFn({ subagentPendingResolvers: this.subagentPendingResolvers }, chatId, runId)
  }

  getActiveTurnProfile(chatId: string): SendToStartingProfile | null {
    const active = this.activeTurns.get(chatId)
    if (!active?.clientTraceId || active.profilingStartedAt === undefined) {
      return null
    }

    return {
      traceId: active.clientTraceId,
      startedAt: active.profilingStartedAt,
    }
  }

  clearDrainingStream(chatId: string): void {
    this.drainingStreams.delete(chatId)
  }

  async stopDraining(chatId: string) {
    return stopDrainingFn(this.chatManagementDeps(), chatId)
  }

  async closeChat(chatId: string) {
    return closeChatFn(this.chatManagementDeps(), chatId)
  }

  async enqueueMessage(chatId: string, content: string, attachments: ChatAttachment[], options?: SendMessageOptions) {
    return enqueueMessageFn(this.sendCommandDeps(), chatId, content, attachments, options)
  }

  async deliverPrompt(chatId: string, content: string, attachments: ChatAttachment[], options?: SendMessageOptions) {
    return deliverPromptFn(this.sendCommandDeps(), chatId, content, attachments, options)
  }

  async dequeueAndStartQueuedMessage(chatId: string, queuedMessage: QueuedChatMessage, options?: { steered?: boolean }) {
    return dequeueAndStartQueuedMessageFn(this.sendCommandDeps(), chatId, queuedMessage, options)
  }

  async maybeStartNextQueuedMessage(chatId: string, options?: { replay?: boolean }) {
    return maybeStartNextQueuedMessageFn(this.sendCommandDeps(), chatId, options)
  }

  async clearChatContext(chatId: string) {
    return clearChatContextFn(this.clearChatContextDeps(), chatId)
  }

  private clearChatContextDeps(): ClearChatContextDeps {
    return {
      store: this.store,
      claudeSessions: this.claudeSessions,
      activeTurns: this.activeTurns,
      startingTurns: this.startingTurns,
      pendingTools: this.pendingTools,
      hasLiveWorkflow: (chatId) => hasLiveWorkflowFn(this.sessionLifecycle, chatId),
      closeClaudeSession: (chatId, session) => this.closeClaudeSession(chatId, session),
      stopCodexSession: (chatId) => this.codexManager.stopSession(chatId),
      stopAntigravitySession: (chatId) => this.antigravityManager.stopSession(chatId),
      emitStateChange: (chatId) => this.emitStateChange(chatId),
    }
  }

  private startTurnDeps(): StartTurnDeps {
    return {
      activeTurns: this.activeTurns,
      startingTurns: this.startingTurns,
      claudeSessions: this.claudeSessions,
      drainingStreams: this.drainingStreams,
      mentionedSubagentIdsByChat: this.mentionedSubagentIdsByChat,
      store: this.store,
      codexManager: this.codexManager,
      antigravityManager: this.antigravityManager,
      subagentOrchestrator: this.getSubagentOrchestrator(),
      clearDrainingStream: (chatId) => this.clearDrainingStream(chatId),
      emitStateChange: (chatId, opts) => this.emitStateChange(chatId, opts),
      getSubagents: () => this.getSubagents(),
      getBeacons: this.getBeacons,
      isBeaconOnline: (beaconId) => this.beaconRegistry?.isOnline(beaconId) ?? false,
      getAppSettingsSnapshot: () => this.getAppSettingsSnapshot(),
      listSkills: (chatId) => this.skillAccess.listSkills(chatId),
      mcpSkills: this.mcpSkills ?? undefined,
      generateTitleInBackground: (chatId, content, localPath, optimisticTitle) =>
        generateTitleInBackgroundFn(this.chatManagementDeps(), chatId, content, localPath, optimisticTitle),
      pendingTools: this.pendingTools,
      startClaudeTurn: (args) => this.startClaudeTurn(args),
      findLastUserMessageId: (chatId) => this.findLastUserMessageId(chatId),
      runTurn: (active) => runTurnFn(this.runTurnDeps(), active),
    }
  }

  async startTurnForChat(args: StartTurnForChatArgs) {
    return startTurnForChatFn(this.startTurnDeps(), args)
  }

  findLastUserMessageId(chatId: string): string | null {
    return this.store.getLastUserMessageId(chatId)
  }

  private loopTasks(): LoopTaskPort {
    return {
      project: (chatId) => this.store.getChatTasks(chatId),
      mergeBranch: (workdir, branch) => mergeLoopBranch(workdir, branch),
    }
  }

  private spawnClaudeTurnDeps(): SpawnClaudeTurnDeps {
    return {
      store: this.store,
      loopTasks: this.loopTasks(),
      claudeSessions: this.claudeSessions,
      activeTurns: this.activeTurns,
      mentionedSubagentIdsByChat: this.mentionedSubagentIdsByChat,
      oauthPool: this.oauthPool,
      startClaudeSessionFn: this.startClaudeSessionFn,
      subagentOrchestrator: this.getSubagentOrchestrator(),
      toolCallback: this.toolCallback,
      tunnelGateway: this.tunnelGateway,
      isLoopArmed: (chatId) => this.isLoopArmed(chatId),
      mcpSkills: this.mcpSkills ?? undefined,
      boardRegistry: this.boardRegistry ?? undefined,
      inboxRegistry: this.inboxRegistry ?? undefined,
      beaconRegistry: this.beaconRegistry ?? undefined,
      peerMessenger: this.peerMessenger ?? undefined,
      chatgpt: this.chatgpt ?? undefined,
      getBeacons: this.getBeacons,
      closeClaudeSession: (chatId, session) => this.closeClaudeSession(chatId, session),
      enforceClaudeSessionBudget: (protectedChatId?) => this.enforceClaudeSessionBudget(protectedChatId),
      readLlmProvider: () => this.readLlmProvider(),
      getCustomProviderCredential: (id) => this.getCustomProviderCredential(id),
      buildPoolUnavailableMessage: (reservedFor, scopeSuffix) => buildPoolUnavailableMessageFn(this.sessionLifecycle, reservedFor, scopeSuffix),
      listOpenRouterModelsFn: this.listOpenRouterModelsFn,
      getSubagents: () => this.getSubagents(),
      getAppSettingsSnapshot: () => this.getAppSettingsSnapshot(),
      getEnabledCustomMcpServers: () => getEnabledCustomMcpServersFn(this.sessionConfig),
      buildOAuthBearers: (servers) => buildOAuthBearersFn(this.sessionConfig, servers),
      setupLoop: (chatId, input) => this.setupLoop({ chatId, input }),
      armCron: (chatId, command) => this.armCron(chatId, command),
      updateCron: (chatId, jobId, patch) => this.updateCron(chatId, jobId, patch),
      stopLoop: (chatId, reason) => this.stopLoop(chatId, reason),
      resumeLoop: (chatId) => this.resumeLoop(chatId),
      resolveChatPolicy: (chatId) => this.resolveChatPolicy(chatId),
      getCostBaselineUsd: (chatId) => this.store.getLatestClaudeCumulativeCostUsd(chatId),
      runClaudeSession: (session) => { this.sessionRuns.track("[kanna/agent] claude session run failed:", this.runClaudeSession(session)) },
      emitStateChange: (chatId) => { this.emitStateChange(chatId) },
      onCompaction: (event) => { this.handleCompaction(event) },
      onCliCommands: (commands) => { this.cliCommands?.record(commands) },
    }
  }

  private handleCompaction(event: CompactionEvent): void {
    const provider = this.store.getChat(event.chatId)?.provider
    if (event.phase === "pre") {
      recordCompactionStarted(provider, event.trigger)
      return
    }
    if (event.summary === undefined) return
    const entry = buildCompactSummaryEntry({ sessionId: event.sessionId, summary: event.summary })
    if (!entry) return
    this.store
      .appendMessage(event.chatId, entry)
      .then(() => { this.emitStateChange(event.chatId) })
      .catch((error: Error) => {
        log.warn("[kanna/compaction] failed to persist the compaction summary", String(error))
      })
  }

  startClaudeTurn(args: SpawnClaudeTurnArgs): Promise<HarnessTurn> {
    return spawnClaudeTurn(this.spawnClaudeTurnDeps(), args)
  }

  async send(command: Extract<ClientCommand, { type: "chat.send" }>) {
    return sendCommandFn(this.sendCommandDeps(), command)
  }

  async enqueue(command: Extract<ClientCommand, { type: "message.enqueue" }>) {
    if (typeof command.autoResumeOnRateLimit === "boolean") {
      this.autoResumeByChat.set(command.chatId, command.autoResumeOnRateLimit)
    }
    this.analytics.track("message_sent")
    const queuedMessage = await this.enqueueMessage(command.chatId, command.content, command.attachments ?? [], {
      provider: command.provider,
      model: command.model,
      modelOptions: command.modelOptions,
      planMode: command.planMode,
      origin: command.origin,
    })
    return { queuedMessageId: queuedMessage.id }
  }

  async steer(command: Extract<ClientCommand, { type: "message.steer" }>) {
    return steerFn(this.chatManagementDeps(), command)
  }

  async dequeue(command: Extract<ClientCommand, { type: "message.dequeue" }>) {
    return dequeueFn(this.chatManagementDeps(), command)
  }

  async forkChat(chatId: string) {
    return forkChatFn(this.chatManagementDeps(), chatId)
  }

  async recreateLegacyTasks(chatId: string): Promise<void> {
    const chat = this.store.getChat(chatId)
    if (!chat) throw new Error(`chat ${chatId} not found`)
    if (chat.provider !== null && chat.provider !== "claude") {
      throw new Error("Recreating retired tasks needs a Claude chat: the native task tools belong to Claude sessions.")
    }
    const projection = this.store.getChatTasks(chatId)
    const tasks = unmigratedLegacyTasks(projection)
    if (tasks.length === 0) return
    await this.enqueueMessage(chatId, renderLegacyTaskMigrationPrompt(tasks, projection.legacy.notes), [])
    await this.maybeStartNextQueuedMessage(chatId)
  }

  async dismissLegacyTasks(chatId: string): Promise<void> {
    if (!this.store.getChat(chatId)) throw new Error(`chat ${chatId} not found`)
    const dismissed = await this.store.dismissLegacyTasks(chatId)
    if (dismissed.length > 0) this.emitStateChange(chatId)
  }

  private runClaudeSessionDeps(): RunClaudeSessionDeps {
    return {
      endpointFirstEntryTimeoutMs: this.endpointFirstEntryTimeoutMs,
      claudeSessions: this.claudeSessions,
      activeTurns: this.activeTurns,
      pendingTools: this.pendingTools,
      oauthPool: this.oauthPool,
      claudeLimitDetector: this.claudeLimitDetector,
      claudeAuthErrorDetector: this.claudeAuthErrorDetector,
      store: this.store,
      emitStateChange: (chatId?) => { this.emitStateChange(chatId) },
      handleLimitDetection: (chatId, detection) => handleLimitDetectionFn(this.sessionErrorHandlerDeps(), chatId, detection),
      maybeRegisterSdkWorkflowsDir: (session) => { maybeRegisterSdkWorkflowsDirFn(this.sessionLifecycle, session) },
      getSubagents: () => this.getSubagents(),
      resolveBackgroundTaskMaxMs: () => this.resolveBackgroundTaskMaxMs(),
      handleAuthFailure: (session, detection) => handleAuthFailureFn(this.sessionErrorHandlerDeps(), session, detection),
      closeClaudeSession: (chatId, session) => { this.closeClaudeSession(chatId, session) },
      maybeStartNextQueuedMessage: (chatId) => this.maybeStartNextQueuedMessage(chatId),
      onChatSettled: (chatId) => this.peerMessenger?.onChatSettled(chatId) ?? Promise.resolve(),
      onPromptDelivered: (session, promptId) => this.midTurnDelivery.onPromptDelivered(session, promptId),
      onTurnResult: (session) => { this.midTurnDelivery.onTurnResult(session) },
      turnEndGuard: this._turnEndGuard,
      onLiveBlock: this.liveBlocks
        ? (chatId, block) => { this.liveBlocks!.publish(chatId, block) }
        : undefined,
      onBackgroundTaskLaunch: this.backgroundTaskOutputRegistry
        ? (chatId, taskId, outputPath) => {
            this.backgroundTaskOutputRegistry!.trackTask(chatId, taskId, outputPath)
          }
        : undefined,
      onBackgroundTaskSettle: this.backgroundTaskOutputRegistry
        ? (chatId, taskId) => {
            this.backgroundTaskOutputRegistry!.untrackTask(chatId, taskId)
          }
        : undefined,
    }
  }

  async runClaudeSession(session: ClaudeSessionState) {
    return runClaudeSessionLoop(this.runClaudeSessionDeps(), session)
  }

  private runTurnDeps(): RunTurnDeps {
    return {
      store: this.store,
      activeTurns: this.activeTurns,
      drainingStreams: this.drainingStreams,
      oauthPool: this.oauthPool,
      handleLimitDetection: (chatId, detection) => handleLimitDetectionWithoutPool(this.sessionErrorHandlerDeps(), chatId, detection),
      emitStateChange: (chatId) => { this.emitStateChange(chatId) },
      clearDrainingStream: (chatId) => { this.clearDrainingStream(chatId) },
      startTurnForChat: (args) => this.startTurnForChat(args),
      maybeStartNextQueuedMessage: (chatId) => this.maybeStartNextQueuedMessage(chatId),
      onChatSettled: (chatId) => this.peerMessenger?.onChatSettled(chatId) ?? Promise.resolve(),
      stopCodexSession: (chatId) => this.codexManager.stopSession(chatId),
      turnEndGuard: this._codexTurnEndGuard,
    }
  }

  async emitAutoContinueEvent(event: ChatAutomationEvent): Promise<void> {
    await emitAutoContinueEventFn(this.autoContinueDeps(), event)
  }

  async fireAutoContinue(chatId: string, scheduleId: string) {
    return fireAutoContinueFn(this.autoContinueDeps(), chatId, scheduleId)
  }

  async acceptAutoContinue(chatId: string, scheduleId: string, scheduledAt: number): Promise<void> {
    return acceptAutoContinueFn(this.autoContinueDeps(), chatId, scheduleId, scheduledAt)
  }

  async rescheduleAutoContinue(chatId: string, scheduleId: string, scheduledAt: number): Promise<void> {
    return rescheduleAutoContinueFn(this.autoContinueDeps(), chatId, scheduleId, scheduledAt)
  }

  async cancelAutoContinue(chatId: string, scheduleId: string, reason: "user" | "chat_deleted"): Promise<void> {
    return cancelAutoContinueFn(this.autoContinueDeps(), chatId, scheduleId, reason)
  }

  private async deliverSubagentToMain(
    chatId: string,
    runId: string,
    outcome: BackgroundRunOutcome,
  ): Promise<void> {
    return deliverSubagentToMainFn(this.loopCommandDeps(), chatId, runId, outcome)
  }

  async recoverArmedLoopWakes(): Promise<string[]> {
    return recoverArmedLoopWakesFn(this.loopCommandDeps())
  }

  async setupLoop(args: {
    chatId: string
    input: LoopSetupInput
  }): Promise<SetupLoopHandlerResult> {
    return setupLoopFn(this.loopCommandDeps(), args)
  }

  isLoopArmed(chatId: string): LoopState | null {
    return isLoopArmedFn(this.loopCommandDeps(), chatId)
  }

  async stopLoop(chatId: string, reason: "goal_met" | "user_send" | "chat_deleted"): Promise<void> {
    return stopLoopFn(this.loopCommandDeps(), chatId, reason)
  }

  async resumeLoop(chatId: string): Promise<ResumeLoopResult> {
    return resumeLoopFn(this.loopCommandDeps(), chatId)
  }

  onCronJobsChange: (() => void) | null = null

  async runCronCommand(
    chatId: string,
    result: import("#shared/cron/types.ts").CronParseResult,
    selection?: import("#server/cron/commands.ts").CronModelSelection,
  ): Promise<string | null> {
    return runCronCommandFn(this.cronCommandDeps(), chatId, result, selection)
  }

  async armCron(chatId: string, command: string): Promise<{ jobId: string }> {
    const parsed = parseCronCommand(command)
    if (!parsed?.ok || parsed.command.sub !== "arm") {
      throw new Error(`not an armable /cron command: ${command}`)
    }
    const deps = { ...this.cronCommandDeps(), cronConfirm: undefined }
    const jobId = await runCronCommandFn(deps, chatId, parsed)
    if (!jobId) throw new Error(`arm_cron: no job id returned for command: ${command}`)
    return { jobId }
  }

  async updateCron(
    chatId: string,
    jobId: string,
    patch: import("#shared/cron/types.ts").CronJobPatch,
  ): Promise<void> {
    await runCronCommandFn(this.cronCommandDeps(), chatId, {
      ok: true,
      command: { sub: "update", jobId, patch },
    })
  }

  async disarmCronJobsForChat(chatId: string): Promise<void> {
    await disarmCronJobsForChatFn(this.cronCommandDeps(), chatId)
    this.cronScheduler?.clearChat(chatId)
    this.cronSkipCoalescer.clearChat(chatId)
  }

  async fireCronJob(chatId: string, jobId: string, note?: string) {
    return fireCronJobFn(this.cronFireDeps(), chatId, jobId, note)
  }

  async reconcileCronRunsAtBoot(
    missed: ReadonlyArray<{ chatId: string; jobId: string; missedCount: number }>,
    chatIds: readonly string[],
  ): Promise<void> {
    return reconcileCronRunsAtBootFn(
      {
        ...this.cronCommandDeps(),
        getQueuedMessages: (chatId) => this.store.getQueuedMessages(chatId),
      },
      missed,
      chatIds,
    )
  }

  drainCronOutcomes(): Promise<void> {
    return this.cronOutcomes.drain()
  }

  listLiveSchedules(chatId: string): string[] {
    return listLiveSchedulesFn(this.loopCommandDeps(), chatId)
  }

  async cancel(chatId: string, options?: { hideInterrupted?: boolean }) {
    this.peerMessenger?.cancelWaits(chatId)
    return cancelChatFn(this.cancelHandlerDeps(), chatId, options)
  }

  async respondTool(command: Extract<ClientCommand, { type: "chat.respondTool" }>) {
    return respondToolFn(this.toolRespondDeps(), command)
  }

  async respondSubagentTool(command: Extract<ClientCommand, { type: "chat.respondSubagentTool" }>) {
    return respondSubagentToolFn(this.subagentToolResponseDeps(), command)
  }

  async cancelSubagentRun(
    command: Extract<ClientCommand, { type: "chat.cancelSubagentRun" }>,
  ) {
    cancelSubagentRunFn(this.subagentToolResponseDeps(), command)
  }
}
