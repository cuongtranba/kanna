import { startMemory } from "#server/memory/memory-boot.ts"
import { LOCAL_ENVIRONMENT_ID } from "#shared/run-environments/settings.ts"
import type { AgentProvider } from "#shared/core-types.ts"
import { wireRunEnvironments } from "#server/run-scheduler/wire-run-environments.ts"
import { homedir } from "node:os"
import path from "node:path"
import type { Server } from "bun"
import { isErrnoException } from "#shared/errors.ts"
import { serveHttp } from "#server/server-io.adapter.ts"
import { defaultCloudflaredBin } from "#server/share-defaults.adapter.ts"
import { getKeybindingsFilePath, getLlmProviderFilePath, getRuntimeProfile } from "#shared/branding.ts"
import { CLOUDFLARE_TUNNEL_DEFAULTS, type McpOAuthState } from "#shared/types.ts"
import type { ShareMode } from "#shared/share.ts"
import { createPasswordAuth, type PasswordAuth } from "#server/better-auth.adapter.ts"
import { createRemoteMcpRuntime, type RemoteMcpOverrides } from "#server/remote-mcp/remote-mcp-boot.ts"
import { EventStore } from "#server/event-store.ts"
import { claudeSandboxSupported } from "#server/claude-sandbox-support.adapter.ts"
import { newProjectHarness } from "#shared/harness-profile.ts"
import { Lifetime } from "#server/lifetime.ts"
import { PushManager, realWebPushSender } from "#server/push/push-manager.ts"
import { startUpdateNotifier } from "#server/push/update-notifier.ts"
import { loadOrGenerateVapidKeys } from "#server/push/vapid.adapter.ts"
import { resolveVapidSubject } from "#shared/vapid-subject.ts"
import { AgentCoordinator } from "#server/agent-coordinator.ts"
import type { AgentToolsBridge } from "#server/agent-tools-bridge.ts"
import { createPeerMessaging } from "#server/peer-messaging/create-peer-messaging.ts"
import { startMcpSkills } from "#server/mcp-skills/mcp-skills-boot.ts"
import { createCustomMcpServerResolver } from "#server/claude-session-config-helpers.ts"
import { ensureFreshMcpToken } from "#server/mcp-oauth.adapter.ts"
import type { AgentCoordinatorArgs } from "#server/agent-coordinator-types.ts"
import { resolveAgentRuntimeConfig } from "#server/agent-runtime-config.ts"
import { POLICY_DEFAULT } from "#shared/permission-policy.ts"
import { KannaAnalyticsReporter, type AnalyticsReporter } from "#server/analytics.ts"
import { AppSettingsManager } from "#server/app-settings.ts"
import { DiffStore } from "#server/diff-store.ts"
import { discoverProjects, type DiscoveredProject } from "#server/discovery.adapter.ts"
import { KeybindingsManager } from "#server/keybindings.ts"
import { readIntEnv } from "#server/env-int.ts"
import { llmProviderFileAt } from "#server/llm-provider.ts"
import { OpenRouterModelCache } from "#server/openrouter-models.ts"
import { fetchOpenRouterModelsRaw } from "#server/openrouter-models-io.adapter.ts"
import { createClaudeModelCache } from "#server/claude-models.ts"
import { createCodexModelCache } from "#server/codex-models.ts"
import { withResolvedClaudeModel } from "#server/provider-catalog.ts"
import { getMachineDisplayName } from "#server/machine-name.adapter.ts"
import { TerminalManager } from "#server/terminal-manager.ts"
import { TerminalPidRegistry } from "#server/terminal-pid-registry.adapter.ts"
import { createBoardRegistry } from "#server/board-registry.ts"
import { createBoardStore } from "#server/board-store.adapter.ts"
import { createBoardSync } from "#server/board-sync.ts"
import { startWork as runStartWork, startWorkView as runStartWorkView, type StartWorkDeps } from "#server/board-start-work.ts"
import { addWorktree, isDirty, listWorktrees, localBranchExists, removeWorktree } from "#server/worktree-store.adapter.ts"
import { resolveWorktreeCleanup, worktreeCleanupView, type WorktreeCleanupDeps } from "#server/board-worktree-cleanup.ts"
import type { CleanupDecision } from "#shared/boards/worktree-cleanup.ts"
import type { RepoSuggestion } from "#shared/boards/sync-types.ts"
import { readOriginRepoSlug } from "#server/diff-store-git-branch.ts"
import { createGitHubIssuesProvider } from "#server/github-issues.adapter.ts"
import { readGitHubCliToken } from "#server/github-cli.adapter.ts"
import { UpdateManager } from "#server/update-manager.ts"
import { PackageUpdateManager } from "#server/package-update-manager.ts"
import { createSkillUpdateChecker } from "#server/skill-update-checker.adapter.ts"
import { createClaudePluginUpdateChecker, buildClaudePluginCheckerDeps, findClaudeBinary } from "#server/claude-plugin-update-checker.adapter.ts"
import { createCodexPluginUpdateChecker, buildCodexPluginCheckerDepsForEnv } from "#server/codex-plugin-update-checker.adapter.ts"
import { buildPackageUpdateAppliers } from "#server/package-update-appliers-boot.adapter.ts"
import { readPackageInventory as readHostPackageInventory } from "#server/package-inventory-io.adapter.ts"
import { compareVersions, type UpdateInstallAttemptResult } from "#server/cli-runtime.ts"
import { createUpdateStrategy } from "#server/update-strategy.ts"
import { startProjectRouter } from "#server/project-router-boot.ts"
import { createWsRouter } from "#server/ws-router.ts"
import type { SocketState } from "#server/ws-router-utils.ts"
import { ScheduleManager } from "#server/auto-continue/schedule-manager.ts"
import { CronScheduler } from "#server/cron/scheduler.ts"
import { OAuthTokenPool } from "#server/oauth-pool/oauth-token-pool.ts"
import { TunnelGateway } from "#server/cloudflare-tunnel/gateway.ts"
import { TunnelManager } from "#server/cloudflare-tunnel/tunnel-manager.adapter.ts"
import { TunnelLifecycle } from "#server/cloudflare-tunnel/lifecycle.ts"
import { initToolCallbackOnBoot, type ToolCallbackService } from "#server/tool-callback.ts"
import { SessionShareService } from "#server/session-share/index.ts"
import { stopTurnsForShutdown } from "#server/restart-resume.ts"
import { rehydrateScheduledWork } from "#server/scheduled-work-rehydrate.ts"
import { startLeftoverProcessGuard } from "#server/leftover-process-stopper.adapter.ts"
import { initObservability } from "#server/otel.adapter.ts"
import { createWorkflowRegistry } from "#server/workflow-registry.ts"
import { createSlashCommandSources } from "#server/slash-command-sources.adapter.ts"
import { createSubagentTranscriptRegistry } from "#server/subagent-transcript-registry.ts"
import { createFollowedSessionRegistry } from "#server/followed-session-registry.ts"
import { statSessionFile } from "#server/followed-session-io.adapter.ts"
import { createBackgroundTaskOutputRegistry } from "#server/background-task-output-registry.ts"
import { createLiveBlockHub } from "#server/live-block-throttle.ts"
import { backgroundTaskOutputIo } from "#server/background-task-output-io.adapter.ts"
import { createClaudeSessionTail } from "#server/claude-session-tail.ts"
import { listWorkflowRunDirs, readWorkflowDir, readWorkflowRunJournal, watchWorkflowDir, watchWorkflowRunDirs } from "#server/workflow-watch-io.adapter.ts"
import { readWorkflowAgentTranscriptLines } from "#server/workflow-agent-transcript-io.adapter.ts"
import { SnapshotStore } from "#server/session-share/snapshot-store.adapter.ts"
import { buildChatSnapshot } from "#server/session-share/snapshot-builder.ts"
import { createSnapshotSources } from "#server/session-share/snapshot-sources.ts"
import { startSnapshotSweep } from "#server/session-share/sweep.ts"
import { log } from "#shared/log.ts"
import { createHttpDispatcher } from "#server/http-dispatcher.ts"
import { unprotectedExposureWarning } from "#server/request-origin-guard.ts"
import { buildBeaconAwareWebsocket, createBeaconServices, type BeaconServices } from "#server/beacon-services.ts"
import { createGenUIDatasetService } from "#server/genui/dataset-service-boot.ts"
import { buildAgentAppSettingsView } from "#server/agent-app-settings-view.ts"
import { createWebhookService } from "#server/webhooks/webhook-boot.ts"
import { createReferencedChatIds } from "#server/inbound/referenced-chat-ids.ts"
import { createProblemRetry } from "#server/inbox/problem-retry.ts"
import { createInbox, createInboxReplyActions, inboxHandlerResolver, mcpAutopilotSourceResolver, mcpOutboxSourceResolver, startInboxSnooze, wireInboxAutopilot, wireInboxPush } from "#server/inbox/inbox-boot.ts"
import { createInboxOutbox } from "#server/inbox/inbox-outbox.ts"
import type { InboxActions } from "#server/ws-router-inbox.ts"
import { startMcpSources } from "#server/mcp-sources/mcp-sources-boot.ts"
import { startRouterHousekeeping } from "#server/router-housekeeping.ts"
import { createStoreBus } from "#server/service-bus/service-bus-boot.ts"
import type { WebhookService } from "#server/webhooks/webhook-service.ts"

export { buildAgentAppSettingsView }

function resolveCloudflaredPath(settingsPath: string): string {
  if (settingsPath !== CLOUDFLARE_TUNNEL_DEFAULTS.cloudflaredPath) return settingsPath
  return defaultCloudflaredBin
}

const IMPORT_FOLLOW_POLL_MS = 2000
const IMPORT_FOLLOW_ACTIVE_WINDOW_MS = 600_000
const IMPORT_FOLLOW_IDLE_MS = 600_000
export const MAX_REQUEST_BODY_BYTES = 128 * 1024 * 1024

export interface StartKannaServerOptions {
  port?: number
  host?: string
  openBrowser?: boolean
  share?: ShareMode
  dataDir?: string
  distDir?: string
  password?: string | null
  strictPort?: boolean
  trustProxy?: boolean
  onMigrationProgress?: (message: string) => void
  readClaudeModelsAtStartup?: boolean
  discoverProjects?: () => DiscoveredProject[]
  homeDir?: string
  update?: {
    version: string
    fetchLatestVersion: (packageName: string) => Promise<string>
    installVersion: (packageName: string, version: string) => UpdateInstallAttemptResult
  }
  analytics?: AnalyticsReporter
  readPackageInventory?: () => ReturnType<typeof readHostPackageInventory>
  agentOverrides?: Pick<AgentCoordinatorArgs, "claudeLimitDetector" | "startClaudeSession" | "generateTitle">
  remoteMcpOverrides?: RemoteMcpOverrides
}

interface ApplicationServices {
  store: EventStore
  diffStore: DiffStore
  auth: PasswordAuth | null
  agentToolsBridge: AgentToolsBridge
  analytics: AnalyticsReporter
  updateManager: UpdateManager | null
  agent: AgentCoordinator
  router: ReturnType<typeof createWsRouter>
  refreshDiscovery: () => Promise<DiscoveredProject[]>
  beacon: BeaconServices
  appSettings: AppSettingsManager
  tunnelGateway: TunnelGateway
  sessionShareService: SessionShareService
  webhooks: WebhookService
  scheduleManager: ScheduleManager
  cronScheduler: CronScheduler
  inboxActions: InboxActions
  bus: ReturnType<typeof createStoreBus>
  lifetime: Lifetime
}

async function createApplicationServices(options: StartKannaServerOptions): Promise<ApplicationServices> {
  const runtimeProfile = getRuntimeProfile()
  const store = new EventStore(options.dataDir, undefined, () => newProjectHarness({ workspaceBoundaryEnabled: appSettings.getSnapshot().workspaceBoundaryForNewProjects, sandboxAvailable: claudeSandboxSupported() }))
  const machineDisplayName = getMachineDisplayName()
  await store.initialize()
  const lifetime = new Lifetime()
  const bus = createStoreBus(store)
  lifetime.defer("teardown", async () => {
    await store.flush()
    await store.snapshotAndTruncateLogs()
  })
  const inbox = await createInbox(store.dataDir, bus)
  let broadcastChatState: ((chatId: string) => void) | null = null
  let pushFollowedSessions: (() => void) | null = null

  const toolCallback: ToolCallbackService = await initToolCallbackOnBoot({
    store,
    serverSecret: process.env.KANNA_SERVER_SECRET ?? crypto.randomUUID(),
    onStateChange: (chatId) => broadcastChatState?.(chatId),
    getBeacons: () => appSettings.getSnapshot().customBeacons,
    whileBlocked: (...run) => agent.runs.whileBlocked(...run),
  })

  store.recoverDanglingChatTools(Date.now())
  const vapid = await loadOrGenerateVapidKeys(store.dataDir)
  await store.migrateLegacyTranscripts(options.onMigrationProgress)

  let discoveredProjects: DiscoveredProject[] = []
  const runDiscovery = options.discoverProjects ?? discoverProjects
  async function refreshDiscovery() {
    discoveredProjects = runDiscovery()
    return discoveredProjects
  }
  await refreshDiscovery()
  const terminalPidRegistry = new TerminalPidRegistry(path.join(store.dataDir, "terminals.json"))
  const reapedTerminals = await terminalPidRegistry.reapStale()
  if (reapedTerminals.length > 0) {
    log.info(`[kanna] reaped ${reapedTerminals.length} orphan terminal process group(s) from previous run`)
  }
  const boardStore = createBoardStore({ filePath: path.join(store.dataDir, "boards.db") })
  const boardRegistry = createBoardRegistry({ store: boardStore })
  const boardSync = createBoardSync({
    registry: boardRegistry,
    store: boardStore,
    providers: new Map([["github-issues", createGitHubIssuesProvider()]]),
    readToken: readGitHubCliToken,
    now: () => Date.now(),
  })
  const workflowRegistry = createWorkflowRegistry({
    read: readWorkflowDir,
    watch: (dir, onChange) => watchWorkflowDir(dir, onChange),
    listRunDirs: listWorkflowRunDirs,
    watchRunDirs: (dir, onChange) => watchWorkflowRunDirs(dir, onChange),
    readRunJournal: readWorkflowRunJournal,
    readAgentTranscriptLines: readWorkflowAgentTranscriptLines,
  })
  const subagentTranscriptRegistry = createSubagentTranscriptRegistry()
  const backgroundTaskOutputRegistry = createBackgroundTaskOutputRegistry(backgroundTaskOutputIo)
  const liveBlocks = createLiveBlockHub()
  if (process.env.KANNA_CLAUDE_DRIVER === "pty") {
    log.warn("[kanna] KANNA_CLAUDE_DRIVER=pty is ignored: the PTY driver was removed and Claude chats run on the Agent SDK. Unset the variable to silence this warning.")
  }
  const { homeDir = homedir(), readPackageInventory = readHostPackageInventory } = options
  const keybindings = new KeybindingsManager(getKeybindingsFilePath(homeDir))
  const llmProvider = llmProviderFileAt(getLlmProviderFilePath(homeDir))
  const appSettings = new AppSettingsManager(path.join(store.dataDir, "settings.json"))
  lifetime.defer("quiesce", () => keybindings.dispose())
  lifetime.defer("quiesce", () => appSettings.dispose())
  const beacon = createBeaconServices({ appSettings })
  lifetime.defer("quiesce", () => beacon.stop())
  await appSettings.initialize()
  const observability = initObservability({
    dataDir: store.dataDir,
    telemetry: appSettings.getSnapshot().telemetry,
    machineName: machineDisplayName,
    onVitals: startLeftoverProcessGuard(),
  })
  lifetime.defer("quiesce", () => observability.shutdown())
  appSettings.onChange((snapshot) => observability.applyTelemetrySettings(snapshot.telemetry))
  const pushManager = new PushManager({
    store,
    sender: realWebPushSender,
    vapid,
    getContactSubject: () =>
      resolveVapidSubject(appSettings.getSnapshot().push.contactSubject, vapid.subject),
  })
  await pushManager.initialize()
  const openrouterModelCache = new OpenRouterModelCache({ fetchRaw: fetchOpenRouterModelsRaw, ttlMs: 60 * 60 * 1000, now: () => Date.now() })
  const codexModelCache = createCodexModelCache(store.dataDir)
  const snapshotStore = new SnapshotStore(path.join(store.dataDir, "shares"))
  let agent!: AgentCoordinator
  const genuiDatasets = createGenUIDatasetService(store, appSettings, (chatId) => agent.resolveChatPolicy(chatId))
  const snapshotSources = createSnapshotSources(store, genuiDatasets)
  const sessionShareService = new SessionShareService({
    events: store,
    snapshotStore,
    buildSnapshot: (chatId) => buildChatSnapshot(snapshotSources, chatId),
    getDefaultTtlHours: () => appSettings.getSnapshot().shareDefaultTtlHours,
    owner: () => "owner",
  })
  const snapshotSweepHandle = startSnapshotSweep(sessionShareService, 24 * 60 * 60 * 1000)
  lifetime.defer("quiesce", () => snapshotSweepHandle.stop())
  await keybindings.initialize()
  const auth = options.password
    ? await createPasswordAuth({
        dataDir: store.dataDir,
        password: options.password,
        trustProxy: options.trustProxy ?? false,
        appSettings,
      })
    : null
  if (auth) lifetime.defer("teardown", () => auth.dispose())
  const analytics = options.analytics ?? new KannaAnalyticsReporter({
    settings: appSettings,
    currentVersion: options.update?.version ?? "unknown",
    environment: runtimeProfile === "dev" ? "dev" : "prod",
  })
  const terminals = new TerminalManager({ pidRegistry: terminalPidRegistry })
  lifetime.defer("teardown", () => terminals.closeAll())
  const updateManager: UpdateManager | null = (() => {
    if (!options.update) return null
    let manager: UpdateManager | null = null
    const strategy = createUpdateStrategy({
      reloaderEnv: process.env.KANNA_RELOADER,
      currentVersion: options.update.version,
      fetchLatestVersion: options.update.fetchLatestVersion,
      installVersion: options.update.installVersion,
      latestVersionHint: () => {
        const snapshot = manager?.getSnapshot()
        if (!snapshot) return null
        const latest = snapshot.latestVersion
        const current = snapshot.currentVersion
        if (!latest) return current
        return compareVersions(latest, current) > 0 ? latest : current
      },
      repoDir: process.env.KANNA_REPO_DIR,
    })
    manager = new UpdateManager({
      currentVersion: options.update.version,
      checker: strategy.checker,
      reloader: strategy.reloader,
      devMode: runtimeProfile === "dev",
      trackEvent: analytics.track.bind(analytics),
    })
    return manager
  })()
  const packageUpdateManager = new PackageUpdateManager({
    inventory: readPackageInventory,
    checkers: [
      createSkillUpdateChecker({ fetchFn: fetch, token: null }),
      createClaudePluginUpdateChecker(
        buildClaudePluginCheckerDeps(),
      ),
      createCodexPluginUpdateChecker(buildCodexPluginCheckerDepsForEnv()),
    ],
    appliers: buildPackageUpdateAppliers(findClaudeBinary()),
    settings: () => appSettings.getSnapshot().packageUpdates,
    timer: { setInterval, clearInterval },
    now: Date.now, hasAnyChatBusy: () => agent.hasAnyChatBusy(),
  })
  lifetime.defer("quiesce", () => packageUpdateManager.stop())
  const tunnelManager = new TunnelManager({
    cloudflaredPath: resolveCloudflaredPath(appSettings.getSnapshot().cloudflareTunnel.cloudflaredPath),
    onEvent: async (event) => {
      await store.appendTunnelEvent(event)
      broadcastChatState?.(event.chatId)
    },
  })
  const tunnelLifecycle = new TunnelLifecycle({
    onSourceExit: (tunnelId) => { void tunnelManager.stop(tunnelId, "source_exited") },
  })
  const tunnelGateway = new TunnelGateway({
    manager: tunnelManager,
    lifecycle: tunnelLifecycle,
    settings: appSettings,
    store,
    broadcast: (chatId) => broadcastChatState?.(chatId),
  })
  lifetime.defer("quiesce", () => tunnelGateway.shutdown())
  const oauthPool = new OAuthTokenPool(
    () => appSettings.getSnapshot().claudeAuth.tokens,
    (id, patch) => {
      appSettings.mutateTokenStatus(id, patch).catch((err) => {
        log.warn("[oauth-pool] token status write failed:", err)
      })
    },
    Date.now,
    () => appSettings.getSnapshot().claudeAuth.concurrencyDefault,
  )
  const claudeModelCache = createClaudeModelCache({ pool: oauthPool, cwd: store.dataDir, processEnv: process.env })
  if (options.readClaudeModelsAtStartup) void claudeModelCache.list()
  const diffStore = new DiffStore(undefined, oauthPool)
  const { localCatalog, cliCommands } = await createSlashCommandSources(store.dataDir, () => router.scheduleBroadcast(), homeDir)

  const scheduleManager = new ScheduleManager({
    fire: async (chatId, scheduleId) => {
      await agent.fireAutoContinue(chatId, scheduleId)
    },
  })
  lifetime.defer("quiesce", () => scheduleManager.shutdown())
  const cronScheduler = new CronScheduler({
    fire: async (chatId, jobId) => {
      await agent.fireCronJob(chatId, jobId)
    },
  })
  let cronDrain: Promise<void> = Promise.resolve()
  lifetime.defer("quiesce", () => { cronDrain = cronScheduler.shutdown() })
  const liveModels = () => ({ claude: claudeModelCache.current(), codex: codexModelCache.current() })
  const getAppSettingsSnapshot = () => buildAgentAppSettingsView(appSettings.getSnapshot(), liveModels())
  const persistOAuthState = async (id: string, oauth: McpOAuthState) => {
    await appSettings.writePatch({ customMcpServers: { setOAuthState: { id, oauth } } })
  }
  const resolveCustomMcpServers = createCustomMcpServerResolver({
    getAppSettingsSnapshot,
    ensureFreshToken: (server, opts) => ensureFreshMcpToken(server, opts),
    persistOAuthState,
  })
  const mcpSkills = startMcpSkills({
    appSettings,
    resolveServers: resolveCustomMcpServers,
    store,
    slashSources: { localCatalog, cliCommands },
    onChange: () => router.scheduleBroadcast(),
    lifetime,
  })
  const memory = startMemory({ appSettings, store, env: process.env, oauthPool })
  const getRunVariables = (provider: AgentProvider) => appSettings.getRunVariables(LOCAL_ENVIRONMENT_ID, provider)
  const { agentToolsBridge, ...peerMessaging } = createPeerMessaging(
    store,
    () => agent,
    () => appSettings.getSnapshot().peerMessagesInbound,
    resolveCustomMcpServers,
    getRunVariables,
    mcpSkills.host,
    memory.access,
  )
  agent = new AgentCoordinator({
    store,
    ...peerMessaging,
    mcpSkills,
    memory: memory.access,
    scheduleManager,
    cronScheduler,
    runtimeConfig: resolveAgentRuntimeConfig(process.env),
    ...options.agentOverrides,
    analytics,
    tunnelGateway,
    oauthPool,
    toolCallback,
    workflowRegistry,
    boardRegistry,
    inboxRegistry: inbox,
    beaconRegistry: beacon.registry,
    getBeacons: () => appSettings.getSnapshot().customBeacons,
    backgroundTaskOutputRegistry,
    liveBlocks,
    subagentTranscriptRegistry,
    localCatalog,
    cliCommands,
    genuiDatasets,
    onTurnOutcome: (chatId, outcome) => { pushManager.noteTurnOutcome(chatId, outcome); memory.noteTurnOutcome(chatId, outcome) },
    chatPolicy: { ...POLICY_DEFAULT, defaultAction: "auto-allow" },
    getSubagents: () => {
      const { subagents, customModels } = appSettings.getSnapshot()
      return subagents.map((subagent) => withResolvedClaudeModel(subagent, customModels, liveModels()))
    },
    getAppSettingsSnapshot,
    getRunVariables,
    ...wireRunEnvironments(store, appSettings, oauthPool),
    persistOAuthState,
    readLlmProvider: llmProvider.read,
    getCustomProviderCredential: (id) => appSettings.getCustomProviderCredential(id),
    listOpenRouterModels: () => openrouterModelCache.list(),
    onStateChange: (chatId?: string, broadcastOptions?: { immediate?: boolean }) => {
      if (chatId) {
        if (broadcastOptions?.immediate) {
          void router.broadcastChatAndSidebar(chatId)
          return
        }
        router.scheduleChatStateBroadcast(chatId)
        return
      }
      router.scheduleBroadcast()
    },
  })

  const webhooks = await createWebhookService(store.dataDir, store, agent, bus, inbox, process.env.KANNA_WEBHOOKS !== "disabled")
  const mcpSources = startMcpSources(appSettings, store, agent, bus, inbox, lifetime)
  const inboxOutbox = createInboxOutbox({
    registry: inbox,
    resolveSource: mcpOutboxSourceResolver(mcpSources),
    callTool: mcpSources.callTool,
    rememberKey: mcpSources.rememberKey,
  })
  const inboxAutopilot = wireInboxAutopilot(inbox, inboxOutbox, mcpSources)
  const { inboxActions } = createInboxReplyActions(store, agent, inbox, inboxHandlerResolver(webhooks.registry, mcpSources), inboxOutbox, inboxAutopilot, createProblemRetry({ inbox, store, agent }))
  const startWorkDeps: StartWorkDeps = {
    registry: boardRegistry,
    getProject: (projectId) => {
      const project = store.getProject(projectId)
      return project ? { id: project.id, localPath: project.localPath } : null
    },
    chatExists: (chatId) => store.getChat(chatId) !== null,
    listWorktrees,
    localBranchExists,
    addWorktree,
    createChat: (projectId, chatOptions) => store.createChat(projectId, chatOptions),
    sendPrompt: async (chatId, content) => {
      await agent.send({ type: "chat.send", chatId, content }, "board")
    },
  }
  const startWork = (cardId: string) => runStartWork(startWorkDeps, cardId)
  const startWorkView = (cardId: string) => runStartWorkView(startWorkDeps, cardId)
  const cleanupDeps: WorktreeCleanupDeps = {
    registry: boardRegistry,
    getProject: startWorkDeps.getProject,
    listWorktrees,
    isDirty,
    previewMerge: async (repoRoot, branch) => {
      const preview = await diffStore.previewMergeBranch({
        projectPath: repoRoot,
        branch: { kind: "local", name: branch },
      })
      return { commitCount: preview.commitCount, hasConflicts: preview.hasConflicts }
    },
    mergeBranch: async (projectId, repoRoot, branch) => {
      const merged = await diffStore.mergeBranch({
        projectPath: repoRoot,
        branch: { kind: "local", name: branch },
      })
      return merged.ok ? { ok: true, message: `Merged ${branch}` } : { ok: false, message: merged.message }
    },
    removeWorktree,
  }
  const suggestSyncRepos = async (boardId: string): Promise<readonly RepoSuggestion[]> => {
    const board = boardRegistry.getBoard(boardId)
    const project = board ? store.getProject(board.ownerId) : null
    if (!project) return []
    const slug = await readOriginRepoSlug(project.localPath)
    const [owner, repo] = slug?.split("/") ?? []
    const named = owner && repo ? { owner, repo } : null
    return [{
      projectId: project.id,
      projectName: project.title,
      repo: named,
      boundTo: named
        ? boardRegistry.repoBindingOwner({ provider: "github-issues", ...named }, boardId)
        : null,
    }]
  }
  const cleanupView = (cardId: string) => worktreeCleanupView(cleanupDeps, cardId)
  const resolveCleanup = (cardId: string, decision: CleanupDecision) =>
    resolveWorktreeCleanup(cleanupDeps, cardId, decision)

  const followedSessionRegistry = createFollowedSessionRegistry({
    statFile: statSessionFile,
    openTail: (chatId, sourcePath) => createClaudeSessionTail({ chatId, sourcePath, store }),
    isTurnActive: (chatId) => agent.hasActiveTurn(chatId),
    now: Date.now,
    onChange: () => pushFollowedSessions?.(),
    activeWindowMs: readIntEnv(
      process.env.KANNA_IMPORT_FOLLOW_ACTIVE_WINDOW_MS,
      IMPORT_FOLLOW_ACTIVE_WINDOW_MS,
    ),
    idleMs: readIntEnv(process.env.KANNA_IMPORT_FOLLOW_IDLE_MS, IMPORT_FOLLOW_IDLE_MS),
  })

  const router = createWsRouter({
    store,
    diffStore,
    agent,
    terminals,
    keybindings,
    appSettings,
    analytics,
    tunnelGateway,
    llmProvider,
    readPackageInventory,
    listOpenRouterModels: () => openrouterModelCache.list(),
    listCodexModels: () => codexModelCache.list(),
    listClaudeModels: () => claudeModelCache.list(),
    refreshDiscovery,
    getDiscoveredProjects: () => discoveredProjects,
    machineDisplayName,
    updateManager,
    pushManager,
    workflowRegistry,
    boardRegistry,
    beaconRegistry: beacon.registry,
    authEnabled: auth !== null,
    boardSync,
    startWork,
    startWorkView,
    cleanupView,
    resolveCleanup,
    suggestSyncRepos,
    backgroundTaskOutputRegistry,
    liveBlocks,
    subagentTranscriptRegistry,
    followedSessionRegistry,
    sessionShare: sessionShareService,
    packageUpdateManager,
    genuiDatasets,
    projectRouter: startProjectRouter(store, oauthPool),
    memory,
    webhooks: webhooks.registry,
    inbox,
    mcpSources,
    referencedChatIds: createReferencedChatIds({ mcpSources, webhooks: webhooks.registry, inbox }),
    inboxActions,
  })

  lifetime.defer("teardown", () => router.dispose())
  lifetime.defer("teardown", () => agent.dispose())
  lifetime.defer("settle", async () => {
    await stopTurnsForShutdown({ store }, agent.placement.beginShutdown(), (chatId) => agent.cancel(chatId))
    await agent.drainCronOutcomes()
    await cronDrain
  })
  webhooks.registry.subscribe(() => { router.pushWebhooks() })
  inbox.subscribe(() => { router.pushInbox() })
  wireInboxPush(inbox, pushManager, inboxHandlerResolver(webhooks.registry, mcpSources), mcpAutopilotSourceResolver(mcpSources))
  if (updateManager !== null) startUpdateNotifier({ updates: updateManager, push: pushManager, lifetime })
  lifetime.defer("quiesce", await startInboxSnooze(inbox))
  broadcastChatState = (chatId: string) => { router.scheduleChatStateBroadcast(chatId) }
  pushFollowedSessions = () => { router.pushFollowedSessions() }
  agent.onCronJobsChange = () => { router.pushCronJobs() }
  packageUpdateManager.start()

  startRouterHousekeeping({
    router,
    followedSessions: followedSessionRegistry,
    followedSessionPollMs: readIntEnv(process.env.KANNA_IMPORT_FOLLOW_POLL_MS, IMPORT_FOLLOW_POLL_MS),
    lifetime,
  })

  return {
    store,
    diffStore,
    auth,
    agentToolsBridge,
    analytics,
    updateManager,
    agent,
    router,
    refreshDiscovery,
    beacon,
    appSettings,
    tunnelGateway,
    sessionShareService,
    webhooks,
    scheduleManager,
    cronScheduler,
    inboxActions,
    bus,
    lifetime,
  }
}

async function shutdownServices(services: ApplicationServices, server: Server<SocketState>): Promise<void> {
  await services.lifetime.disposeAll()
  server.stop(true)
}

const MAX_PORT_ATTEMPTS = 20

export async function startKannaServer(options: StartKannaServerOptions = {}) {
  const services = await createApplicationServices(options)
  const { store, diffStore, updateManager, appSettings, auth, sessionShareService, router, refreshDiscovery, beacon, analytics } = services

  const remoteMcp = createRemoteMcpRuntime({ auth, appSettings, store, commands: router, refreshDiscovery, bus: services.bus, localCatalog: services.agent.localCatalog, overrides: options.remoteMcpOverrides })
  const distDir = options.distDir ?? path.join(import.meta.dirname, "..", "..", "dist", "client")
  const hostname = options.host ?? "127.0.0.1"
  const trustProxy = options.trustProxy ?? false
  const fetchHandler = createHttpDispatcher({ store, appSettings, auth, sessionShare: sessionShareService, remoteMcp, distDir, agentTools: services.agentToolsBridge, webhooks: services.webhooks, beaconTransferTickets: beacon.registry.transfer.tickets, inboxApproveProposal: services.inboxActions.approveProposal, bindHost: hostname, trustProxy })
  const exposureWarning = unprotectedExposureWarning({ hasPassword: auth !== null, trustProxy, bindHost: hostname })
  if (exposureWarning !== null) log.warn(exposureWarning)

  const port = options.port ?? 3210
  const strictPort = options.strictPort ?? false
  const development = getRuntimeProfile() === "dev"

  let server!: Server<SocketState>
  let actualPort = port

  for (let attempt = 0; attempt < MAX_PORT_ATTEMPTS; attempt++) {
    try {
      server = serveHttp<SocketState>({
        port: actualPort,
        hostname,
        development,
        maxRequestBodySize: MAX_REQUEST_BODY_BYTES,
        fetch: fetchHandler,
        websocket: buildBeaconAwareWebsocket(router, beacon.connection),
      })
      break
    } catch (err) {
      const isAddrInUse = isErrnoException(err) && err.code === "EADDRINUSE"
      if (!isAddrInUse || strictPort || attempt === MAX_PORT_ATTEMPTS - 1) throw err
      log.info(`Port ${actualPort} is in use, trying ${actualPort + 1}...`)
      actualPort++
    }
  }

  await services.tunnelGateway.reapOrphanedTunnels()

  const boundPort = server.port ?? actualPort
  remoteMcp.start(boundPort)
  services.agentToolsBridge.bindPort(boundPort)

  analytics.trackLaunch({ port: boundPort, host: hostname, openBrowser: options.openBrowser ?? true, share: options.share ?? false, password: options.password ?? null, strictPort })

  rehydrateScheduledWork(services)

  return {
    port: boundPort,
    development: server.development,
    store,
    diffStore,
    updateManager,
    appSettings,
    beaconTransferTickets: beacon.registry.transfer.tickets,
    stop: () => remoteMcp.stop().then(() => shutdownServices(services, server)),
  }
}
