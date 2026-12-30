import type { SetupLoopHandlerResult } from "#server/kanna-mcp.ts"
import { claudeTaskListId } from "#shared/chat-tasks/types.ts"
import { chatToolEventObserver, PendingToolSlots } from "#server/pending-tool-slot.ts"
import type { LoopSetupInput } from "#server/loop-template.ts"
import type {
  ChatAttachment,
  ChatBackgroundTask,
  PendingToolSnapshot,
  Subagent,
} from "#shared/types.ts"
import type { ClientCommand } from "#shared/protocol.ts"
import { EventStore, type TurnOutcome } from "#server/event-store.ts"
import { NoopAnalyticsReporter, type AnalyticsReporter } from "#server/analytics.ts"
import { CodexAppServerManager } from "#server/codex-app-server.ts"
import { AntigravityAcpManager } from "#server/antigravity-acp.ts"
import { generateTitleForChatDetailed } from "#server/generate-title.ts"
import { QuickResponseAdapter } from "#server/quick-response.ts"
import type { HarnessTurn } from "#server/harness-types.ts"
import { startClaudeSession } from "#server/claude-session-start.ts"
import { DEFAULT_AGENT_RUNTIME_CONFIG, resolveClaudeSessionLifecycle } from "#server/agent-runtime-config.ts"
import { readLlmProviderSnapshot } from "#server/llm-provider.ts"
import { ClaudeLimitDetector } from "#server/auto-continue/limit-detector.ts"
import { ClaudeAuthErrorDetector } from "#server/auto-continue/auth-error-detector.ts"
import type { LoopState } from "#server/auto-continue/read-model.ts"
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
import {
  buildBackgroundTaskWakePrompt,
  buildBackgroundTasksAbandonedMessage,
} from "#server/claude-prompt-helpers.ts"
import { appendTurnError } from "#server/claude-turn-outcome.ts"
import { log } from "#shared/log.ts"
import type { SendToStartingProfile } from "#server/claude-steer-log.ts"
import type { SendMessageOptions } from "#server/claude-turn-starter-types.ts"
import type { ActiveTurn, ClaudeSessionState } from "#server/claude-session-state.ts"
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
  nextQueuedTurn,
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
import { isWorktreeOfSameRepo, readOracleScript } from "#server/loop-template-io.adapter.ts"
import { writeSubagentReply } from "#server/subagent-entry-cap.adapter.ts"
import { currentBranchName, mergeLoopBranch } from "#server/loop-integrate-io.adapter.ts"
import { runVerifyCommand } from "#server/loop-verify-io.adapter.ts"
import { resetClaudeTaskList } from "#server/claude-task-list.adapter.ts"
import { homedir } from "node:os"
import { isClaudeSdkProvider } from "#server/provider-catalog.ts"
import { createCoordinatorTurnEndGuards } from "#server/turn-end-guards.ts"
import { createCronRepair } from "#server/cron/repair.ts"
import { createCronConfirm } from "#server/cron/confirm.ts"
import { createModelEscalation, type ModelEscalation } from "#server/model-escalation.ts"
import { resolveChatCwd } from "#server/claude-session-config.ts"
import { createChatPlacement, createRunPlacement, type PlacedChats } from "#server/run-scheduler/run-placement.ts"
import type { RunScheduler } from "#server/run-scheduler/run-scheduler.ts"
import { createChatRunScheduler, subagentRun } from "#server/run-scheduler/chat-runs.ts"
import type { RunOrigin } from "#shared/run-environments/run-origin.ts"
import { createLocalSkillAccess } from "#server/skill-invocation.ts"
import { readCatalogFileBody } from "#server/local-catalog-io.adapter.ts"
import { recordTurnTerminalMetrics } from "#server/turn-metrics.ts"
import type {
  AgentCoordinatorArgs,
  ClaudeSessionLifecycleOptions,
} from "#server/agent-coordinator-types.ts"

type SessionRegistry =
  & ClaudeSessionConfigHelpersDeps
  & SessionLifecycleDeps
  & SessionErrorHandlerDeps
  & AutoContinueCommandDeps
  & LoopCommandDeps
  & CronFireDeps
  & CancelHandlerDeps
  & Omit<ChatManagementDeps, "reportBackgroundError">
  & SendCommandDeps
  & SubagentWiringDeps
  & SubagentToolResponseDeps
  & ToolRespondDeps
  & SessionStateQueryDeps
  & ClearChatContextDeps
  & StartTurnDeps
  & SpawnClaudeTurnDeps
  & RunClaudeSessionDeps
  & RunTurnDeps & Pick<PlacedChats, "runQuotas" | "runs">

export class AgentCoordinator {
  readonly store: EventStore
  private readonly onStateChange: (chatId?: string, options?: { immediate?: boolean }) => void
  readonly analytics: AnalyticsReporter
  readonly codexManager: CodexAppServerManager
  readonly antigravityManager: AntigravityAcpManager
  readonly midTurnDelivery: MidTurnDelivery
  reportBackgroundError: ((message: string) => void) | null = null
  private readonly activeTurns = new Map<string, ActiveTurn>()
  private readonly pendingTools = new PendingToolSlots(chatToolEventObserver(() => this.store))
  private readonly drainingStreams = new Map<string, { turn: HarnessTurn }>()
  private readonly claudeSessions = new Map<string, ClaudeSessionState>()
  readonly cronScheduler: import("#server/cron/scheduler.ts").CronScheduler | null
  readonly cronSkipCoalescer = new CronSkipCoalescer()
  private readonly cronOutcomes = new DetachedWork()
  private readonly sessionRuns = new DetachedWork()
  private readonly unsubscribeTurnTerminal: () => void
  readonly getSubagents: () => Subagent[]
  readonly getAppSettingsSnapshot: NonNullable<AgentCoordinatorArgs["getAppSettingsSnapshot"]>
  readonly runs: RunScheduler
  readonly placement = createChatPlacement(() => this.registry)
  private readonly subagentOrchestrator: SubagentOrchestrator
  getSubagentOrchestrator(): SubagentOrchestrator {
    return this.subagentOrchestrator
  }
  hasAnyChatBusy(): boolean {
    return isAnyChatBusy(this.registry)
  }
  readonly autoResumeByChat = new Map<string, boolean>()
  readonly toolCallback: ToolCallbackService | null
  readonly claudeSessionLifecycle: ClaudeSessionLifecycleOptions
  private readonly claudeSessionSweepTimer: ReturnType<typeof setInterval> | null
  readonly beaconRegistry: import("#server/beacon-registry.ts").BeaconRegistry | null
  readonly peerMessenger: import("#server/peer-messaging/peer-messenger.ts").PeerMessenger | null
  readonly mcpSkills: import("#server/mcp-skills/mcp-skill-access.ts").McpSkillAccess | null
  readonly getBeacons: () => readonly import("#shared/beacon-config.ts").BeaconConfig[]
  readonly localCatalog: import("#server/local-catalog.ts").LocalCatalogService | null
  readonly cliCommands: import("#server/claude-cli-commands.ts").ClaudeCliCommands | null
  private readonly registry: SessionRegistry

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
    const config = args.runtimeConfig ?? DEFAULT_AGENT_RUNTIME_CONFIG
    this.cronScheduler = args.cronScheduler ?? null
    const cronRepair = createCronRepair({
      escalation: this._buildModelEscalation({
        name: "cron/repair",
        enabled: config.cronRepairEnabled,
        drain: true,
      }),
    })
    const cronConfirm = createCronConfirm({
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
    const onTurnOutcome = args.onTurnOutcome
    this.unsubscribeTurnTerminal = this.store.subscribeTurnTerminal((chatId, outcome, error) => {
      this.handleTurnTerminal(chatId, outcome, error, onTurnOutcome)
    })
    this.getSubagents = args.getSubagents ?? (() => [])
    this.getAppSettingsSnapshot = args.getAppSettingsSnapshot ?? (() => ({}))
    this.runs = createChatRunScheduler(args, {
      chats: () => this.registry,
      nextTurn: (chatId, wish) => nextQueuedTurn(this.registry, chatId, wish),
    })
    this.subagentOrchestrator = new SubagentOrchestrator({
      store: this.store,
      runs: this.runs,
      describeRun: (run) => subagentRun(this.registry, run),
      appSettings: { getSnapshot: () => ({ subagents: this.getSubagents() }) },
      startProviderRun: (a) => buildSubagentProviderRunForChatFn(this.registry, {
        subagent: a.subagent,
        chatId: a.chatId,
        primer: a.primer,
        userInstruction: a.userInstruction,
        runId: a.runId,
        abortSignal: a.abortSignal,
        depth: a.depth,
        ancestorSubagentIds: a.ancestorSubagentIds,
        parentUserMessageId: a.parentUserMessageId,
        worktree: a.worktree,
      }),
      onRunTerminal: (chatId, runId) => {
        rejectPendingResolversForRunFn(this.registry, chatId, runId)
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
    this.toolCallback = args.toolCallback ?? null
    this.claudeSessionLifecycle = resolveClaudeSessionLifecycle(args.claudeSessionLifecycle, config.claudeSessionLifecycle)
    this.claudeSessionSweepTimer = this.claudeSessionLifecycle.sweepIntervalMs > 0
      ? setInterval(() => { this.sweepIdleClaudeSessions() }, this.claudeSessionLifecycle.sweepIntervalMs)
      : null
    this.claudeSessionSweepTimer?.unref?.()
    this.beaconRegistry = args.beaconRegistry ?? null
    this.peerMessenger = args.peerMessenger ?? null
    this.mcpSkills = args.mcpSkills ?? null
    this.getBeacons = args.getBeacons ?? (() => [])
    this.localCatalog = args.localCatalog ?? null
    this.cliCommands = args.cliCommands ?? null
    const skillAccess = createLocalSkillAccess(this.localCatalog, (id) => resolveChatCwd(this.store, id), readCatalogFileBody)
    const { boardRegistry, liveBlocks, backgroundTaskOutputRegistry } = args
    this.registry = {
      store: this.store,
      activeTurns: this.activeTurns,
      startingTurns: new Map(),
      pendingTools: this.pendingTools,
      claudeSessions: this.claudeSessions,
      drainingStreams: this.drainingStreams,
      runs: this.runs,
      ...createRunPlacement(args, () => this.registry),
      mentionedSubagentIdsByChat: new Map(),
      autoResumeByChat: this.autoResumeByChat,
      tokenRotationDedupe: new Map(),
      subagentPendingResolvers: new Map(),
      analytics: this.analytics,
      codexManager: this.codexManager,
      antigravityManager: this.antigravityManager,
      subagentOrchestrator: this.subagentOrchestrator,
      oauthPool: args.oauthPool ?? null,
      scheduleManager: args.scheduleManager ?? null,
      cronScheduler: this.cronScheduler,
      toolCallback: this.toolCallback,
      tunnelGateway: args.tunnelGateway ?? null,
      workflowRegistry: args.workflowRegistry ?? null,
      boardRegistry,
      inboxRegistry: args.inboxRegistry,
      beaconRegistry: this.beaconRegistry ?? undefined,
      peerMessenger: this.peerMessenger ?? undefined,
      mcpSkills: this.mcpSkills ?? undefined,
      memory: args.memory,
      claudeLimitDetector: args.claudeLimitDetector ?? new ClaudeLimitDetector(),
      claudeAuthErrorDetector: new ClaudeAuthErrorDetector(),
      chatPolicy: args.chatPolicy ?? POLICY_DEFAULT,
      startClaudeSessionFn: args.startClaudeSession ?? startClaudeSession,
      listOpenRouterModelsFn: args.listOpenRouterModels ?? null,
      persistOAuthState: args.persistOAuthState ?? null,
      proactiveCompactEnabled: config.proactiveCompactEnabled,
      endpointFirstEntryTimeoutMs: config.endpointFirstEntryTimeoutMs,
      defaultIdleMs: this.claudeSessionLifecycle.idleMs,
      defaultMaxResidentSessions: this.claudeSessionLifecycle.maxResidentSessions,
      homeDir: homedir(),
      skipCoalescer: this.cronSkipCoalescer,
      budgetWatch: createCronBudgetWatch(this),
      cronRepair,
      cronConfirm,
      turnEndGuard: turnEndGuards.claude,
      loopTasks: {
        project: (chatId) => this.store.getChatTasks(chatId),
        mergeBranch: (workdir, branch) => mergeLoopBranch(workdir, branch),
      },
      realpath: realpathAdapter,
      isWorktreeOfSameRepo,
      currentBranchName,
      runVerifyCommand,
      readOracleScript,
      writeSubagentReply: (reply) => writeSubagentReply({ ...reply, kannaRoot: this.store.dataDir }),
      isClaudeSdkProvider: (provider) => isClaudeSdkProvider(provider),
      ensureFreshToken: (server, opts) => ensureFreshMcpToken(server, opts),
      now: () => Date.now(),
      getBeacons: this.getBeacons,
      getAutoResumePreference: args.getAutoResumePreference ?? (() => false),
      getSubagents: () => this.getSubagents(),
      getAppSettingsSnapshot: () => this.getAppSettingsSnapshot(),
      readLlmProvider: args.readLlmProvider ?? readLlmProviderSnapshot,
      getCustomProviderCredential: args.getCustomProviderCredential ?? (() => null),
      generateTitle: args.generateTitle
        ?? ((messageContent, cwd) =>
          generateTitleForChatDetailed(messageContent, cwd, new QuickResponseAdapter({ oauthPool: args.oauthPool }))),
      emitStateChange: (chatId?: string, options?: { immediate?: boolean }) => { this.emitStateChange(chatId, options) },
      closeClaudeSession: (chatId: string, session: ClaudeSessionState, opts?: { keepReservation?: boolean }) => {
        closeClaudeSessionFn(this.registry, chatId, session, opts)
      },
      enforceClaudeSessionBudget: (protectedChatId) => { this.enforceClaudeSessionBudget(protectedChatId) },
      hasLiveWorkflow: (chatId) => hasLiveWorkflowFn(this.registry, chatId),
      resolveClaudeIdleMs: () => resolveClaudeIdleMsFn(this.registry),
      maybeRegisterSdkWorkflowsDir: (session) => { maybeRegisterSdkWorkflowsDirFn(this.registry, session) },
      buildPoolUnavailableMessage: (reservedFor, scopeSuffix) =>
        buildPoolUnavailableMessageFn(this.registry, reservedFor, scopeSuffix),
      getEnabledCustomMcpServers: () => getEnabledCustomMcpServersFn(this.registry),
      buildOAuthBearers: (servers) => buildOAuthBearersFn(this.registry, servers),
      resolveChatPolicy: (chatId) => this.resolveChatPolicy(chatId),
      resolveBackgroundTaskMaxMs: () => this.claudeSessionLifecycle.backgroundTaskMaxMs,
      resolveBackgroundTaskMaxWakes: () => this.claudeSessionLifecycle.backgroundTaskMaxWakes,
      wakeBackgroundTaskSession: (chatId, taskIds, wakeNumber, maxWakes) => {
        this.wakeBackgroundTaskSession(chatId, taskIds, wakeNumber, maxWakes)
      },
      notifyBackgroundTasksAbandoned: (chatId, taskIds) => {
        this.notifyBackgroundTasksAbandoned(chatId, taskIds)
      },
      resolveAutoResumeFor: (chatId) => resolveAutoResumeForFn(this.registry, chatId),
      emitAutoContinueEvent: async (event) => { await emitAutoContinueEventFn(this.registry, event) },
      deliverPrompt: async (chatId, content, attachments, options) =>
        deliverPromptFn(this.registry, chatId, content, attachments, options),
      isLoopArmed: (chatId) => this.isLoopArmed(chatId),
      getArmedLoop: (chatId) => toArmedLoopInfo(this.isLoopArmed(chatId)),
      isChatBusy: (chatId) => isChatBusy(this.registry, chatId) || this.runs.isInLine(chatId),
      getChatTaskProjection: (chatId) => this.store.getChatTasks(chatId),
      pushCronJobsUpdate: () => this.onCronJobsChange?.(),
      resolveChatCwd: (chatId) => resolveChatCwd(this.store, chatId),
      getChatRecord: (chatId) => this.store.getChat(chatId),
      setChatEnvironment: (chatId, environmentId) => this.placement.choose(chatId, environmentId),
      holdsBackgroundWork: (chatId) => {
        const session = this.claudeSessions.get(chatId)
        return Object.values(this.store.getSubagentRuns(chatId)).some((run) => run.status === "running")
          || hasLiveWorkflowFn(this.registry, chatId)
          || (session?.isHoldingWork(Date.now()) === true)
      },
      clearChatContext: async (chatId) => clearChatContextFn(this.registry, chatId),
      resetChatTaskList: async (chatId) => {
        if (await resetClaudeTaskList(claudeTaskListId(chatId))) await this.store.recordNativeTaskListReset(chatId)
      },
      createChat: (projectId) => this.store.createChat(projectId),
      enqueueMessage: (chatId, content, attachments, options) =>
        this.enqueueMessage(chatId, content, attachments, options),
      maybeStartNextQueuedMessage: (chatId: string) => this.maybeStartNextQueuedMessage(chatId),
      onChatSpawned: boardRegistry
        ? (originChatId, spawnedChatId) => {
            for (const card of boardRegistry.findCardsByLink("chat", originChatId)) {
              boardRegistry.addCardLink(card.id, "chat", spawnedChatId)
            }
          }
        : undefined,
      rejectPendingResolversForChat: (chatId) => { rejectPendingResolversForChatFn(this.registry, chatId) },
      cancelChatInOrchestrator: (chatId) => this.subagentOrchestrator.cancelChat(chatId),
      cancel: (chatId: string, options?: { hideInterrupted?: boolean }) => this.cancel(chatId, options),
      startQueuedMessageFirst: (chatId, queuedMessage, options) =>
        this.runs.startNext(chatId, { messageId: queuedMessage.id, first: true, steered: options?.steered }),
      stopLoop: async (chatId, reason) => stopLoopFn(this.registry, chatId, reason),
      startTurnForChat: async (turnArgs) => startTurnForChatFn(this.registry, turnArgs),
      runCronCommand: (chatId, result, selection) => this.runCronCommand(chatId, result, selection),
      expandSlashCommand: (chatId, content) => skillAccess.expandSlashCommand(chatId, content),
      expandMcpSkillCommand: (chatId, content) => this.mcpSkills?.expandSlashCommand(chatId, content) ?? null,
      startApprovedPlanTurn: async (chatId, prompt) =>
        this.registry.startQueuedMessageFirst(chatId, await this.enqueueMessage(chatId, prompt, [], { planMode: false, runOrigin: "user" })),
      stopCodexSession: (chatId) => this.codexManager.stopSession(chatId),
      stopAntigravitySession: (chatId) => this.antigravityManager.stopSession(chatId),
      clearDrainingStream: (chatId) => { this.drainingStreams.delete(chatId) },
      isBeaconOnline: (beaconId) => this.beaconRegistry?.isOnline(beaconId) ?? false,
      listSkills: (chatId) => skillAccess.listSkills(chatId),
      generateTitleInBackground: (chatId, content, localPath, optimisticTitle) =>
        generateTitleInBackgroundFn(this.chatManagement(), chatId, content, localPath, optimisticTitle),
      startClaudeTurn: (turnArgs) => this.startClaudeTurn(turnArgs),
      findLastUserMessageId: (chatId) => this.store.getLastUserMessageId(chatId),
      runTurn: (active) => runTurnFn({
        ...this.registry,
        handleLimitDetection: (chatId, detection) => handleLimitDetectionWithoutPool(this.registry, chatId, detection),
        turnEndGuard: turnEndGuards.codex,
      }, active),
      setupLoop: (chatId, input) => this.setupLoop({ chatId, input }),
      armCron: (chatId, command) => this.armCron(chatId, command),
      updateCron: async (chatId, jobId, patch) => {
        await runCronCommandFn(this.registry, chatId, { ok: true, command: { sub: "update", jobId, patch } })
      },
      resumeLoop: (chatId) => this.resumeLoop(chatId),
      getCostBaselineUsd: (chatId) => this.store.getLatestClaudeCumulativeCostUsd(chatId),
      runClaudeSession: (session) => {
        this.sessionRuns.track("[kanna/agent] claude session run failed:", this.runClaudeSession(session))
      },
      onCompaction: (event) => { this.handleCompaction(event) },
      onCliCommands: (commands) => { this.cliCommands?.record(commands) },
      handleLimitDetection: (chatId, detection) => handleLimitDetectionFn(this.registry, chatId, detection),
      handleAuthFailure: (session, detection) => handleAuthFailureFn(this.registry, session, detection),
      onChatSettled: (chatId) => this.peerMessenger?.onChatSettled(chatId) ?? Promise.resolve(),
      onPromptDelivered: (session, promptId) => this.midTurnDelivery.onPromptDelivered(session, promptId),
      onTurnResult: (session) => { this.midTurnDelivery.onTurnResult(session) },
      onLiveBlock: liveBlocks
        ? (chatId, block) => { liveBlocks.publish(chatId, block) }
        : undefined,
      onBackgroundTaskLaunch: backgroundTaskOutputRegistry
        ? (chatId, taskId, outputPath) => { backgroundTaskOutputRegistry.trackTask(chatId, taskId, outputPath) }
        : undefined,
      onBackgroundTaskSettle: backgroundTaskOutputRegistry
        ? (chatId, taskId) => { backgroundTaskOutputRegistry.untrackTask(chatId, taskId) }
        : undefined,
    }
  }

  private async runClaudeSession(session: ClaudeSessionState) {
    return runClaudeSessionLoop(this.registry, session)
  }

  private chatManagement(): ChatManagementDeps {
    return { ...this.registry, reportBackgroundError: this.reportBackgroundError }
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
    if (outcome === "failed") void handleFailedLoopTurn(this.registry, chatId)
    const tag = active?.cronRun
    if (!tag) return
    this.cronOutcomes.track("[kanna/cron] failed to record run outcome:", recordCronTurnOutcomeFn(this.registry, tag, outcome))
  }

  async dispose(gracefulTimeoutMs = 20_000): Promise<void> {
    this.unsubscribeTurnTerminal()
    this.runs.dispose()
    if (this.claudeSessionSweepTimer) clearInterval(this.claudeSessionSweepTimer)
    this.antigravityManager.stopAll()
    const closedPromises = [...this.claudeSessions.entries()].map(([chatId, session]) => {
      const closed = session.session.closed
      this.registry.closeClaudeSession(chatId, session)
      return closed
    })
    const settling = [...closedPromises, ...this.sessionRuns.inFlight()]
    if (settling.length === 0) return
    const timeout = new Promise<void>((resolve) => setTimeout(resolve, gracefulTimeoutMs))
    await Promise.race([Promise.allSettled(settling), timeout])
  }

  getActiveStatuses() {
    return getActiveStatusesFn(this.registry)
  }

  hasActiveTurn(chatId: string): boolean {
    return this.activeTurns.has(chatId)
  }

  getWaitStartedAtByChatId(): Map<string, number> {
    return getWaitStartedAtByChatIdFn(this.registry)
  }

  getPendingTool(chatId: string): PendingToolSnapshot | null {
    return getPendingToolFn(this.registry, chatId)
  }

  getDrainingChatIds(): Set<string> {
    return getDrainingChatIdsFn(this.registry)
  }

  getClaudeSessionStates(): Map<string, "warming" | "active" | "idle"> {
    return getClaudeSessionStatesFn(this.registry)
  }

  getBackgroundTasksByChatId(): Map<string, ChatBackgroundTask[]> {
    return getBackgroundTasksByChatIdFn(this.registry)
  }

  get toolCallbackService(): ToolCallbackService | null {
    return this.toolCallback
  }

  emitStateChange(chatId?: string, options?: { immediate?: boolean }) {
    this.onStateChange(chatId, options)
    this.runs.notify()
  }
  resolveChatPolicy(chatId: string): ChatPermissionPolicy {
    return resolveChatPolicyFn(this.registry, chatId)
  }

  private wakeBackgroundTaskSession(
    chatId: string,
    taskIds: string[],
    wakeNumber: number,
    maxWakes: number,
  ): void {
    const prompt = buildBackgroundTaskWakePrompt(taskIds, wakeNumber, maxWakes)
    log.info("[kanna/agent] background-task watchdog wake", { chatId, taskIds, wakeNumber, maxWakes })
    void this.registry.deliverPrompt(chatId, prompt, [], {
      autoContinue: { scheduleId: `bg-task-wake-${wakeNumber}` },
      runOrigin: "agent",
    })
      .catch((error) => {
        const message = toError(error).message
        log.error("[kanna/agent] background-task watchdog wake failed", { chatId, message })
        this.reportBackgroundError?.(`Background-task watchdog wake failed for chat ${chatId}: ${message}`)
      })
  }

  private notifyBackgroundTasksAbandoned(chatId: string, taskIds: string[]): void {
    log.warn("[kanna/agent] background task(s) abandoned at session close", { chatId, taskIds })
    void appendTurnError(this.store, chatId, buildBackgroundTasksAbandonedMessage(taskIds))
      .then(() => { this.emitStateChange(chatId) })
      .catch((error) => {
        const message = toError(error).message
        log.error("[kanna/agent] background-task abandonment notice failed", { chatId, message })
      })
  }

  enforceClaudeSessionBudget(protectedChatId?: string): void {
    enforceClaudeSessionBudgetFn(this.registry, protectedChatId)
  }

  private sweepIdleClaudeSessions(now = Date.now()): void {
    sweepIdleClaudeSessionsFn(this.registry, now)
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

  async stopDraining(chatId: string) {
    return stopDrainingFn(this.chatManagement(), chatId)
  }

  async closeChat(chatId: string) {
    return closeChatFn(this.chatManagement(), chatId)
  }

  async enqueueMessage(chatId: string, content: string, attachments: ChatAttachment[], options?: SendMessageOptions) {
    return enqueueMessageFn(this.registry, chatId, content, attachments, options)
  }

  async maybeStartNextQueuedMessage(chatId: string, options?: { replay?: boolean }) {
    return maybeStartNextQueuedMessageFn(this.registry, chatId, options)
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
    return spawnClaudeTurn(this.registry, args)
  }

  async send(command: Extract<ClientCommand, { type: "chat.send" }>, sentBy?: RunOrigin) {
    return sendCommandFn(this.registry, command, sentBy)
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
    return steerFn(this.chatManagement(), command)
  }

  async dequeue(command: Extract<ClientCommand, { type: "message.dequeue" }>) {
    return dequeueFn(this.chatManagement(), command)
  }

  async forkChat(chatId: string) {
    return forkChatFn(this.chatManagement(), chatId)
  }

  async fireAutoContinue(chatId: string, scheduleId: string) {
    return fireAutoContinueFn(this.registry, chatId, scheduleId)
  }

  async acceptAutoContinue(chatId: string, scheduleId: string, scheduledAt: number): Promise<void> {
    return acceptAutoContinueFn(this.registry, chatId, scheduleId, scheduledAt)
  }

  async rescheduleAutoContinue(chatId: string, scheduleId: string, scheduledAt: number): Promise<void> {
    return rescheduleAutoContinueFn(this.registry, chatId, scheduleId, scheduledAt)
  }

  async cancelAutoContinue(chatId: string, scheduleId: string, reason: "user" | "chat_deleted"): Promise<void> {
    return cancelAutoContinueFn(this.registry, chatId, scheduleId, reason)
  }

  private async deliverSubagentToMain(
    chatId: string,
    runId: string,
    outcome: BackgroundRunOutcome,
  ): Promise<void> {
    return deliverSubagentToMainFn(this.registry, chatId, runId, outcome)
  }

  async recoverArmedLoopWakes(): Promise<string[]> {
    return recoverArmedLoopWakesFn(this.registry)
  }

  async setupLoop(args: {
    chatId: string
    input: LoopSetupInput
  }): Promise<SetupLoopHandlerResult> {
    return setupLoopFn(this.registry, args)
  }

  isLoopArmed(chatId: string): LoopState | null {
    return isLoopArmedFn(this.registry, chatId)
  }

  async resumeLoop(chatId: string): Promise<ResumeLoopResult> {
    return resumeLoopFn(this.registry, chatId)
  }

  onCronJobsChange: (() => void) | null = null

  async runCronCommand(
    chatId: string,
    result: import("#shared/cron/types.ts").CronParseResult,
    selection?: import("#server/cron/commands.ts").CronModelSelection,
  ): Promise<string | null> {
    return runCronCommandFn(this.registry, chatId, result, selection)
  }

  async armCron(chatId: string, command: string): Promise<{ jobId: string }> {
    const parsed = parseCronCommand(command)
    if (!parsed?.ok || parsed.command.sub !== "arm") {
      throw new Error(`not an armable /cron command: ${command}`)
    }
    const jobId = await runCronCommandFn({ ...this.registry, cronConfirm: undefined }, chatId, parsed)
    if (!jobId) throw new Error(`arm_cron: no job id returned for command: ${command}`)
    return { jobId }
  }

  async disarmCronJobsForChat(chatId: string): Promise<void> {
    await disarmCronJobsForChatFn(this.registry, chatId)
    this.cronScheduler?.clearChat(chatId)
    this.cronSkipCoalescer.clearChat(chatId)
  }

  async fireCronJob(chatId: string, jobId: string, note?: string) {
    return fireCronJobFn(this.registry, chatId, jobId, note)
  }

  async reconcileCronRunsAtBoot(
    missed: ReadonlyArray<{ chatId: string; jobId: string; missedCount: number }>,
    chatIds: readonly string[],
  ): Promise<void> {
    return reconcileCronRunsAtBootFn(
      {
        ...this.registry,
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
    return listLiveSchedulesFn(this.registry, chatId)
  }

  async cancel(chatId: string, options?: { hideInterrupted?: boolean }) {
    this.peerMessenger?.cancelWaits(chatId)
    this.runs.leaveLine(chatId)
    return cancelChatFn(this.registry, chatId, options)
  }

  async respondTool(command: Extract<ClientCommand, { type: "chat.respondTool" }>) {
    return respondToolFn(this.registry, command)
  }

  async respondSubagentTool(command: Extract<ClientCommand, { type: "chat.respondSubagentTool" }>) {
    return respondSubagentToolFn(this.registry, command)
  }

  async cancelSubagentRun(
    command: Extract<ClientCommand, { type: "chat.cancelSubagentRun" }>,
  ) {
    cancelSubagentRunFn(this.registry, command)
  }
}
