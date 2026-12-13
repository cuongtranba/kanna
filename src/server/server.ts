import path from "node:path"
import type { Server } from "bun"
import { isErrnoException } from "../shared/errors"
import { serveHttp } from "./server-io.adapter"
import { bin as cloudflaredBin } from "cloudflared"
import { getRuntimeProfile } from "../shared/branding"
import { CLOUDFLARE_TUNNEL_DEFAULTS, type McpOAuthState } from "../shared/types"
import type { ShareMode } from "../shared/share"
import { createPasswordAuth, type PasswordAuth } from "./better-auth.adapter"
import { createRemoteMcpRuntime, type RemoteMcpOverrides } from "./remote-mcp/remote-mcp-boot"
import { EventStore } from "./event-store"
import { claudeSandboxSupported } from "./claude-sandbox-support.adapter"
import { newProjectHarness } from "../shared/harness-profile"
import { Lifetime } from "./lifetime"
import { PushManager, realWebPushSender } from "./push/push-manager"
import { loadOrGenerateVapidKeys } from "./push/vapid.adapter"
import { resolveVapidSubject } from "../shared/vapid-subject"
import { AgentCoordinator } from "./agent-coordinator"
import type { AgentToolsBridge } from "./agent-tools-bridge"
import { createPeerMessaging } from "./peer-messaging/create-peer-messaging"
import { startMcpSkills } from "./mcp-skills/mcp-skills-boot"
import { createCustomMcpServerResolver } from "./claude-session-config-helpers"
import { ensureFreshMcpToken } from "./mcp-oauth.adapter"
import type { AgentCoordinatorArgs } from "./agent-coordinator-types"
import { resolveAgentRuntimeConfig } from "./agent-runtime-config"
import { POLICY_DEFAULT } from "../shared/permission-policy"
import type { LimitDetector } from "./auto-continue/limit-detector"
import { KannaAnalyticsReporter } from "./analytics"
import { AppSettingsManager } from "./app-settings"
import { DiffStore } from "./diff-store"
import { discoverProjects, type DiscoveredProject } from "./discovery.adapter"
import { KeybindingsManager } from "./keybindings"
import { readIntEnv } from "./env-int"
import { readLlmProviderSnapshot, validateLlmProviderCredentials, writeLlmProviderSnapshot } from "./llm-provider"
import { OpenRouterModelCache } from "./openrouter-models"
import { fetchOpenRouterModelsRaw } from "./openrouter-models-io.adapter"
import { createCodexModelCache } from "./codex-models"
import { getMachineDisplayName } from "./machine-name.adapter"
import { TerminalManager } from "./terminal-manager"
import { TerminalPidRegistry } from "./terminal-pid-registry.adapter"
import { createBoardRegistry } from "./board-registry"
import { createBoardStore } from "./board-store.adapter"
import { createBoardSync } from "./board-sync"
import { startWork as runStartWork, startWorkView as runStartWorkView, type StartWorkDeps } from "./board-start-work"
import { addWorktree, isDirty, listWorktrees, localBranchExists, removeWorktree } from "./worktree-store.adapter"
import { resolveWorktreeCleanup, worktreeCleanupView, type WorktreeCleanupDeps } from "./board-worktree-cleanup"
import type { CleanupDecision } from "../shared/boards/worktree-cleanup"
import type { RepoSuggestion } from "../shared/boards/sync-types"
import { readOriginRepoSlug } from "./diff-store-git-branch"
import { createGitHubIssuesProvider } from "./github-issues.adapter"
import { readGitHubCliToken } from "./github-cli.adapter"
import { UpdateManager } from "./update-manager"
import { PackageUpdateManager } from "./package-update-manager"
import { createSkillUpdateChecker } from "./skill-update-checker.adapter"
import {
  createClaudePluginUpdateChecker,
  buildClaudePluginCheckerDeps,
  findClaudeBinary,
} from "./claude-plugin-update-checker.adapter"
import {
  createCodexPluginUpdateChecker,
  buildCodexPluginCheckerDepsForEnv,
} from "./codex-plugin-update-checker.adapter"
import { buildPackageUpdateAppliers } from "./package-update-appliers-boot.adapter"
import { readPackageInventory } from "./package-inventory-io.adapter"
import type { UpdateInstallAttemptResult } from "./cli-runtime"
import { compareVersions } from "./cli-runtime"
import { createUpdateStrategy } from "./update-strategy"
import { createWsRouter } from "./ws-router"
import type { SocketState } from "./ws-router-utils"
import { ScheduleManager } from "./auto-continue/schedule-manager"
import { CronScheduler } from "./cron/scheduler"
import { OAuthTokenPool } from "./oauth-pool/oauth-token-pool"
import { TunnelGateway } from "./cloudflare-tunnel/gateway"
import { TunnelManager } from "./cloudflare-tunnel/tunnel-manager.adapter"
import { TunnelLifecycle } from "./cloudflare-tunnel/lifecycle"
import { initToolCallbackOnBoot, type ToolCallbackService } from "./tool-callback"
import { SessionShareService } from "./session-share"
import { rehydrateScheduledWork } from "./scheduled-work-rehydrate"
import { initObservability } from "./otel.adapter"
import { createWorkflowRegistry } from "./workflow-registry"
import { createSlashCommandSources } from "./slash-command-sources.adapter"
import { createSubagentTranscriptRegistry } from "./subagent-transcript-registry"
import { createFollowedSessionRegistry } from "./followed-session-registry"
import { statSessionFile } from "./followed-session-io.adapter"
import { createBackgroundTaskOutputRegistry } from "./background-task-output-registry"
import { createLiveBlockHub } from "./live-block-throttle"
import { backgroundTaskOutputIo } from "./background-task-output-io.adapter"
import { createClaudeSessionTail } from "./claude-session-tail"
import { listWorkflowRunDirs, readWorkflowDir, readWorkflowRunJournal, watchWorkflowDir, watchWorkflowRunDirs } from "./workflow-watch-io.adapter"
import { readWorkflowAgentTranscriptLines } from "./workflow-agent-transcript-io.adapter"
import { SnapshotStore } from "./session-share/snapshot-store.adapter"
import { buildChatSnapshot } from "./session-share/snapshot-builder"
import { createSnapshotSources } from "./session-share/snapshot-sources"
import { startSnapshotSweep } from "./session-share/sweep"
import { log } from "../shared/log"
import { createHttpDispatcher } from "./http-dispatcher"
import { unprotectedExposureWarning } from "./request-origin-guard"
import { buildBeaconAwareWebsocket, createBeaconServices, type BeaconServices } from "./beacon-services"
import { createGenUIDatasetService } from "./genui/dataset-service-boot"
import { buildAgentAppSettingsView } from "./agent-app-settings-view"
import { createWebhookService } from "./webhooks/webhook-boot"
import { createReferencedChatIds } from "./inbound/referenced-chat-ids"
import { createProblemRetry } from "./inbox/problem-retry"
import { createInbox, createInboxReplyActions, inboxHandlerResolver, mcpAutopilotSourceResolver, mcpOutboxSourceResolver, startInboxSnooze, wireInboxAutopilot, wireInboxPush } from "./inbox/inbox-boot"
import { createInboxOutbox } from "./inbox/inbox-outbox"
import type { InboxActions } from "./ws-router-inbox"
import { startMcpSources } from "./mcp-sources/mcp-sources-boot"
import { startRouterHousekeeping } from "./router-housekeeping"
import { createStoreBus } from "./service-bus/service-bus-boot"
import type { WebhookService } from "./webhooks/webhook-service"

export { buildAgentAppSettingsView }

function resolveCloudflaredPath(settingsPath: string): string {
  if (settingsPath !== CLOUDFLARE_TUNNEL_DEFAULTS.cloudflaredPath) return settingsPath
  return cloudflaredBin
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
  discoverProjects?: () => DiscoveredProject[]
  homeDir?: string
  update?: {
    version: string
    fetchLatestVersion: (packageName: string) => Promise<string>
    installVersion: (packageName: string, version: string) => UpdateInstallAttemptResult
  }
  agentOverrides?: {
    claudeLimitDetector?: LimitDetector
    codexLimitDetector?: LimitDetector
    startClaudeSession?: AgentCoordinatorArgs["startClaudeSession"]
  }
  remoteMcpOverrides?: RemoteMcpOverrides
}

interface ApplicationServices {
  store: EventStore
  diffStore: DiffStore
  auth: PasswordAuth | null
  agentToolsBridge: AgentToolsBridge
  analytics: KannaAnalyticsReporter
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
    await bus.stop()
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
  const keybindings = new KeybindingsManager()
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
  })
  lifetime.defer("quiesce", () => observability.shutdown())
  appSettings.onChange((snapshot) => observability.applyTelemetrySettings(snapshot.telemetry))
  bus.attachMirror(appSettings, store.dataDir)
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
  const analytics = new KannaAnalyticsReporter({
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
  const diffStore = new DiffStore(undefined, oauthPool)
  const { localCatalog, cliCommands } = await createSlashCommandSources(store.dataDir, () => router.scheduleBroadcast(), options.homeDir)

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
  const getAppSettingsSnapshot = () => buildAgentAppSettingsView(appSettings.getSnapshot(), codexModelCache.current())
  const persistOAuthState = (id: string, oauth: McpOAuthState) =>
    void appSettings.writePatch({ customMcpServers: { setOAuthState: { id, oauth } } })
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
  const { agentToolsBridge, ...peerMessaging } = createPeerMessaging(
    store,
    () => agent,
    () => appSettings.getSnapshot().peerMessagesInbound,
    resolveCustomMcpServers,
    mcpSkills.host,
    store.dataDir,
  )
  agent = new AgentCoordinator({
    store,
    ...peerMessaging,
    mcpSkills,
    scheduleManager,
    cronScheduler,
    runtimeConfig: resolveAgentRuntimeConfig(process.env),
    claudeLimitDetector: options.agentOverrides?.claudeLimitDetector,
    codexLimitDetector: options.agentOverrides?.codexLimitDetector,
    startClaudeSession: options.agentOverrides?.startClaudeSession,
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
    onTurnOutcome: (chatId, outcome) => pushManager.noteTurnOutcome(chatId, outcome),
    chatPolicy: { ...POLICY_DEFAULT, defaultAction: "auto-allow" },
    getSubagents: () => appSettings.getSnapshot().subagents,
    getAppSettingsSnapshot,
    persistOAuthState,
    readLlmProvider: () => readLlmProviderSnapshot(),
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
      await agent.send({ type: "chat.send", chatId, content })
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
    if (!board) return []
    const projectIds =
      board.ownerKind === "stack"
        ? (store.getStack(board.ownerId)?.projectIds ?? [])
        : [board.ownerId]

    const suggestions = await Promise.all(
      projectIds.map(async (projectId): Promise<RepoSuggestion | null> => {
        const project = store.getProject(projectId)
        if (!project) return null
        const slug = await readOriginRepoSlug(project.localPath)
        const [owner, repo] = slug?.split("/") ?? []
        const named = owner && repo ? { owner, repo } : null
        return {
          projectId,
          projectName: project.title,
          repo: named,
          boundTo: named
            ? boardRegistry.repoBindingOwner({ provider: "github-issues", ...named }, boardId)
            : null,
        }
      }),
    )
    return suggestions.filter((entry): entry is RepoSuggestion => entry !== null)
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
    llmProvider: {
      read: readLlmProviderSnapshot,
      write: writeLlmProviderSnapshot,
      validate: validateLlmProviderCredentials,
    },
    listOpenRouterModels: () => openrouterModelCache.list(),
    listCodexModels: () => codexModelCache.list(),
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
    webhooks: webhooks.registry,
    inbox,
    mcpSources,
    referencedChatIds: createReferencedChatIds({ mcpSources, webhooks: webhooks.registry, inbox }),
    serviceBus: bus,
    inboxActions,
  })

  lifetime.defer("teardown", () => router.dispose())
  lifetime.defer("teardown", () => agent.dispose())
  lifetime.defer("settle", async () => {
    for (const chatId of agent.getActiveTurnChatIds()) {
      await agent.cancel(chatId)
    }
    await agent.drainCronOutcomes()
    await cronDrain
  })
  webhooks.registry.subscribe(() => { router.pushWebhooks() })
  inbox.subscribe(() => { router.pushInbox() })
  bus.subscribeStatus(() => { router.pushServiceBus() })
  wireInboxPush(inbox, pushManager, inboxHandlerResolver(webhooks.registry, mcpSources), mcpAutopilotSourceResolver(mcpSources))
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
