import { chatNotFound, errorMessage, projectNotFound, StaleStateError } from "#shared/errors.ts"
import { randomUUID } from "node:crypto"
import type { CommandOrigin } from "#shared/command-origin.ts"
import { safeJsonParse, type JsonValue } from "#shared/json.ts"
import { log } from "#shared/log.ts"
import type { ServerWebSocket } from "bun"
import { PROTOCOL_VERSION } from "#shared/types.ts"
import { parseClientCommand } from "#shared/commands/index.ts"
import type { ClientCommand, ClientEnvelope, ServerEnvelope, SubscriptionTopic } from "#shared/protocol.ts"
import { parseClientEnvelope } from "#shared/protocol.schema.ts"
import type { AgentCoordinator } from "#server/agent-coordinator.ts"
import type { AnalyticsReporter } from "#server/analytics.ts"
import { NoopAnalyticsReporter } from "#server/analytics.ts"
import type { AppSettingsManager } from "#server/app-settings.ts"
import type { DiscoveredProject } from "#server/discovery.adapter.ts"
import { stampCommandOrigin } from "#server/command-origin-stamp.ts"
import { toJsonValue } from "#server/json-boundary.ts"
import { DiffStore } from "#server/diff-store.ts"
import { EventStore } from "#server/event-store.ts"
import { openExternal } from "#server/external-open.ts"
import { KeybindingsManager } from "#server/keybindings.ts"
import { resolveLocalPath } from "#server/paths.ts"
import { resolveChatCwd } from "#server/claude-session-config.ts"
import { ensureProjectDirectory } from "#server/project-directory.adapter.ts"
import { realFolderPath } from "#server/project-paths-io.adapter.ts"
import { requireStartableProject } from "#server/project-start-guard.ts"
import { TerminalManager } from "#server/terminal-manager.ts"
import type { UpdateManager } from "#server/update-manager.ts"
import type {
  LlmProviderSnapshot,
  LlmProviderValidationResult,
  OpenRouterModel,
  CodexModelCatalog,
} from "#shared/types.ts"
import { importClaudeSessions, importSessionsByIds } from "#server/claude-session-importer.adapter.ts"
import { listWorktrees } from "#server/worktree-store.adapter.ts"
import type { TunnelGateway } from "#server/cloudflare-tunnel/gateway.ts"
import type { PushManager } from "#server/push/push-manager.ts"
import type { SessionShareService } from "#server/session-share/index.ts"
import type { WorkflowRegistry } from "#server/workflow-registry.ts"
import type { BackgroundTaskOutputRegistry } from "#server/background-task-output-registry.ts"
import type { LiveBlockHub } from "#server/live-block-throttle.ts"
import { catalogSourcesOf, providerCatalogOf } from "#server/read-models.ts"
import { handleBoardCommand } from "#server/ws-router-boards.ts"
import type { StartWorkResult, StartWorkView } from "#shared/boards/start-work.ts"
import type { CleanupDecision, WorktreeCleanupView } from "#shared/boards/worktree-cleanup.ts"
import type { WorktreeCleanupOutcome } from "#server/board-worktree-cleanup.ts"
import type { BoardRegistry } from "#server/board-registry.ts"
import type { BeaconRegistry } from "#server/beacon-registry.ts"
import type { BoardSync } from "#server/board-sync.ts"
import type { SubagentTranscriptRegistry } from "#server/subagent-transcript-registry.ts"
import type { FollowedSessionRegistry } from "#server/followed-session-registry.ts"
import { buildFallbackDiffStore, buildFallbackLlmProvider, buildResolvedAppSettings } from "#server/ws-router-defaults.ts"
import { catchMcpOAuthCallback, handleSettingsCommand, type SettingsCommandDeps } from "#server/ws-router-settings.ts"
import { createMcpOAuthCallbackCatcher, type McpOAuthCallbackCatcher } from "#server/mcp-oauth-callback.adapter.ts"
import { handleDiffCommand } from "#server/ws-router-diff.ts"
import { handleObservabilityCommand } from "#server/ws-router-observability.ts"
import { handleAgentCtrlCommand } from "#server/ws-router-agent-ctrl.ts"
import type { AgentCtrlCommandDeps } from "#server/ws-router-agent-ctrl.ts"
import { handlePushCommand } from "#server/ws-router-push.ts"
import { handleMiscCommand } from "#server/ws-router-misc.ts"
import type { MiscCommandDeps } from "#server/ws-router-misc.ts"
import { handleProjectCommand } from "#server/ws-router-project.ts"
import { handleProjectPathsCommand, handleUploadDeleteCommand } from "#server/ws-router-project-files.ts"
import { handleProjectRouteCommand } from "#server/ws-router-project-route.ts"
import type { ProjectRouter } from "#server/project-router.ts"
import { handlePluginsCommand, type PluginsHostDep } from "#server/ws-router-plugins.ts"
import { createPluginsHost } from "#server/plugins/plugin-service-host.ts"
import { listProjectPaths } from "#server/project-paths.ts"
import { deleteProjectUpload } from "#server/uploads.ts"
import { handleGenUICommand } from "#server/ws-router-genui.ts"
import { handleInboxCommand, type InboxActions } from "#server/ws-router-inbox.ts"
import { handleWebhooksCommand } from "#server/ws-router-webhooks.ts"
import type { InboxRegistry } from "#server/inbox/inbox-registry.ts"
import type { McpSourcesTopic } from "#server/mcp-sources/mcp-sources-boot.ts"
import { handleServiceBusCommand } from "#server/ws-router-service-bus.ts"
import { handleChatGptCommand } from "#server/ws-router-chatgpt.ts"
import { createChatGptCallbackCatcher } from "#server/chatgpt/chatgpt-callback.adapter.ts"
import { CHATGPT_DEFAULT_PORT } from "#server/chatgpt/chatgpt-endpoints.ts"
import type { ServiceBusController } from "#server/service-bus/service-bus-boot.ts"
import type { WebhookRegistry } from "#server/webhooks/webhook-registry.ts"
import type { GenUIDatasetService } from "#server/genui/dataset-service.ts"
import { handleChatCommand } from "#server/ws-router-chat.ts"
import { deleteChatCascade } from "#server/chat-teardown.ts"
import type { ChatCommandDeps } from "#server/ws-router-chat.ts"
import { removeProjectKannaFiles } from "#server/project-kanna-files.adapter.ts"
import { removeWorktree } from "#server/worktree-store.adapter.ts"
import {
  ensureSnapshotSignatures,
  logSendToStartingProfile,
  send,
  silentCommandMessage,
  unhandledCommandMessage,
} from "#server/ws-router-utils.ts"
import type { ClientState, CommandConnection } from "#server/ws-router-utils.ts"
import { createEnvelopeBuilder } from "#server/ws-router-envelope.ts"
import { BroadcastManager, type BroadcastManagerDeps } from "#server/ws-router-broadcast.ts"
import type { RepoSuggestion } from "#shared/boards/sync-types.ts"
import type { PackageUpdateManager } from "#server/package-update-manager.ts"

export type { ClientState } from "#server/ws-router-utils.ts"

type RouteOutcome = "unclaimed" | "answered" | "silent"

interface CreateWsRouterArgs {
  store: EventStore
  diffStore?: Pick<DiffStore, "getSnapshot" | "refreshSnapshot" | "initializeGit" | "getGitHubPublishInfo" | "checkGitHubRepoAvailability" | "publishToGitHub" | "listBranches" | "previewMergeBranch" | "mergeBranch" | "syncBranch" | "checkoutBranch" | "createBranch" | "generateCommitMessage" | "commitFiles" | "discardFile" | "ignoreFile" | "readPatch">
  agent: AgentCoordinator
  terminals: TerminalManager
  keybindings: KeybindingsManager
  appSettings?: Pick<AppSettingsManager, "getSnapshot" | "write">
    & Partial<Pick<AppSettingsManager, "setCloudflareTunnel" | "setClaudeAuth" | "writePatch" | "onChange" | "createSubagent" | "updateSubagent" | "deleteSubagent">>
  analytics?: AnalyticsReporter
  tunnelGateway?: TunnelGateway
  llmProvider?: {
    read: () => Promise<LlmProviderSnapshot>
    write: (value: Pick<LlmProviderSnapshot, "provider" | "apiKey" | "model" | "baseUrl">) => Promise<LlmProviderSnapshot>
    validate: (value: Pick<LlmProviderSnapshot, "provider" | "apiKey" | "model" | "baseUrl">) => Promise<LlmProviderValidationResult>
  }
  listOpenRouterModels?: () => Promise<OpenRouterModel[]>
  listCodexModels?: () => Promise<CodexModelCatalog>
  refreshDiscovery: () => Promise<DiscoveredProject[]>
  getDiscoveredProjects: () => DiscoveredProject[]
  machineDisplayName: string
  updateManager: UpdateManager | null
  pushManager: PushManager
  workflowRegistry?: WorkflowRegistry
  boardRegistry?: BoardRegistry
  beaconRegistry?: BeaconRegistry
  boardSync?: BoardSync
  startWork?: (cardId: string) => Promise<StartWorkResult>
  startWorkView?: (cardId: string) => Promise<StartWorkView>
  cleanupView?: (cardId: string) => Promise<WorktreeCleanupView | null>
  resolveCleanup?: (cardId: string, decision: CleanupDecision) => Promise<WorktreeCleanupOutcome>
  suggestSyncRepos?: (boardId: string) => Promise<readonly RepoSuggestion[]>
  backgroundTaskOutputRegistry?: BackgroundTaskOutputRegistry
  liveBlocks?: LiveBlockHub
  subagentTranscriptRegistry?: SubagentTranscriptRegistry
  followedSessionRegistry?: FollowedSessionRegistry
  sessionShare?: SessionShareService
  packageUpdateManager?: PackageUpdateManager
  genuiDatasets?: GenUIDatasetService
  projectRouter?: Pick<ProjectRouter, "route">
  webhooks?: WebhookRegistry
  inbox?: InboxRegistry
  mcpSources?: McpSourcesTopic
  inboxActions?: InboxActions
  serviceBus?: Pick<ServiceBusController, "status" | "resetStore">
  authEnabled?: boolean
  mcpOAuthCallback?: McpOAuthCallbackCatcher
  readPackageInventory?: SettingsCommandDeps["readPackageInventory"]
  skillLockPath?: string
  chatgptLoginPort?: number
  plugins?: PluginsHostDep
  scheduleChatCheck?: BroadcastManagerDeps["scheduleChatCheck"]
  referencedChatIds?: BroadcastManagerDeps["referencedChatIds"]
}

export function createWsRouter({
  store,
  diffStore,
  agent,
  terminals,
  keybindings,
  appSettings,
  analytics,
  tunnelGateway,
  llmProvider,
  listOpenRouterModels,
  listCodexModels,
  refreshDiscovery,
  getDiscoveredProjects,
  machineDisplayName,
  updateManager,
  pushManager,
  workflowRegistry,
  boardRegistry,
  beaconRegistry,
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
  sessionShare,
  packageUpdateManager,
  genuiDatasets,
  projectRouter,
  webhooks,
  inbox,
  mcpSources,
  inboxActions,
  serviceBus,
  authEnabled,
  mcpOAuthCallback,
  readPackageInventory,
  skillLockPath,
  chatgptLoginPort = CHATGPT_DEFAULT_PORT,
  plugins,
  scheduleChatCheck,
  referencedChatIds,
}: CreateWsRouterArgs) {
  const resolvedDiffStore = diffStore ?? buildFallbackDiffStore()
  const resolvedLlmProvider = llmProvider ?? buildFallbackLlmProvider()
  const resolvedAppSettings = buildResolvedAppSettings(appSettings)
  const resolvedPlugins = plugins ?? createPluginsHost(resolvedAppSettings)
  const resolvedAnalytics = analytics ?? NoopAnalyticsReporter
  const resolvedMcpOAuthCallback = mcpOAuthCallback ?? createMcpOAuthCallbackCatcher(
    (callbackUrl) => catchMcpOAuthCallback(resolvedAppSettings, callbackUrl),
  )

  const chatgpt = agent.chatgpt ?? undefined
  const chatgptCallback = createChatGptCallbackCatcher(async (callbackUrl) => {
    if (chatgpt === undefined) return { kind: "expired" }
    return chatgpt.completeLogin(callbackUrl)
  })

  let lastProblemChats = ""

  const envelopeBuilder = createEnvelopeBuilder({
    chatgpt,
    store,
    agent,
    resolvedAppSettings,
    keybindings,
    resolvedDiffStore,
    workflowRegistry,
    boardRegistry,
    beaconRegistry,
    backgroundTaskOutputRegistry,
    followedSessionRegistry,
    webhooks,
    inbox,
    mcpSources,
    serviceBus,
    machineDisplayName,
    updateManager,
    packageUpdateManager,
    getDiscoveredProjects,
    terminals,
    pushManager,
  })

  const broadcast = new BroadcastManager({
    agent,
    store,
    terminals,
    keybindings,
    resolvedAppSettings,
    updateManager,
    packageUpdateManager,
    workflowRegistry,
    boardRegistry,
    beaconRegistry,
    backgroundTaskOutputRegistry,
    liveBlocks,
    envelopeBuilder,
    scheduleChatCheck,
    referencedChatIds,
  })
  const unsubscribeMcpSources = mcpSources?.onStatus(() => { broadcast.pushMcpSources() })
  const unsubscribeChatGpt = chatgpt?.subscribe(() => { broadcast.pushChatGpt() })

  function resolveChatRepoPath(chatId: string): string {
    const cwd = resolveChatCwd(store, chatId)
    if (cwd !== undefined) return cwd
    throw store.getChat(chatId) ? projectNotFound() : chatNotFound()
  }

  function buildChatDeps(ws: CommandConnection): ChatCommandDeps {
    return {
      store,
      agent,
      analytics: resolvedAnalytics,
      setDraftProtection: (chatIds) => { ws.data.protectedDraftChatIds = new Set(chatIds) },
      logSendProfilingFn: logSendToStartingProfile,
      send: (envelope) => send(ws, envelope),
      broadcastChatAndSidebar: (chatId) => broadcast.broadcastChatAndSidebar(chatId),
      broadcastSidebar: () => broadcast.broadcastFilteredSnapshots({ includeSidebar: true }),
      broadcastAll: () => broadcast.broadcastSnapshots(),
      requireStartableProject: (projectId) => requireStartableProject(
        store.getProject(projectId),
        realFolderPath,
        () => broadcast.broadcastFilteredSnapshots({ includeLocalProjects: true }),
      ),
      followedSessionRegistry,
      shares: sessionShare,
      inbox,
    }
  }

  function buildAgentCtrlDeps(ws: CommandConnection): AgentCtrlCommandDeps {
    return {
      agent,
      tunnelGateway,
      send: (envelope) => send(ws, envelope),
      broadcastChatAndSidebar: (chatId) => broadcast.broadcastChatAndSidebar(chatId),
    }
  }

  function buildMiscDeps(ws: CommandConnection): MiscCommandDeps {
    return {
      store,
      terminals,
      agent,
      sessionShare,
      analytics: resolvedAnalytics,
      listWorktrees,
      getOriginHost: () => ws.data.originHost ?? "",
      send: (envelope) => send(ws, envelope),
      broadcastSidebar: () => broadcast.broadcastFilteredSnapshots({ includeSidebar: true }),
      broadcastChatAndSidebar: (chatId) => broadcast.broadcastChatAndSidebar(chatId),
      pushTerminalSnapshot: (terminalId) => broadcast.pushTerminalSnapshot(terminalId),
    }
  }

  function sendBackgroundTaskOutput(
    ws: CommandConnection,
    command: Extract<ClientCommand, { type: "backgroundTasks.getOutput" }>,
    id: string,
  ): boolean {
    const output = backgroundTaskOutputRegistry?.getOutput(command.chatId, command.taskId)
    send(ws, {
      v: PROTOCOL_VERSION,
      type: "snapshot",
      id,
      snapshot: {
        type: "background-task-output",
        data: {
          chatId: command.chatId,
          taskId: command.taskId,
          content: output?.content ?? "",
          truncated: output?.truncated ?? false,
        },
      },
    })
    return true
  }

  async function routeCommand(
    connection: CommandConnection,
    received: ClientCommand,
    id: string,
  ): Promise<RouteOutcome> {
    let answered = false
    const ws: CommandConnection = {
      data: connection.data,
      send: (payload) => connection.send(payload),
      onSent: (envelope) => {
        if (envelope.id === id) answered = true
        connection.onSent?.(envelope)
      },
    }
    const command = stampCommandOrigin(received, ws.data.commandOrigin)
    const sendToClient = (envelope: ServerEnvelope) => send(ws, envelope)
    const handlers: readonly (() => Promise<boolean> | boolean)[] = [
      () => handleChatCommand(buildChatDeps(ws), command, id),
      () => handleMiscCommand(buildMiscDeps(ws), command, id),
      () => handleDiffCommand(
        {
          resolvedDiffStore,
          resolveChatRepoPath,
          send: sendToClient,
          broadcastSnapshots: () => broadcast.broadcastSnapshots(),
        },
        command,
        id,
      ),
      () => handleAgentCtrlCommand(buildAgentCtrlDeps(ws), command, id),
      () => handleSettingsCommand(
        {
          keybindings,
          resolvedAppSettings,
          resolvedAnalytics,
          resolvedLlmProvider,
          listOpenRouterModels,
          listCodexModels,
          packageUpdateManager,
          beaconRegistry,
          authEnabled,
          mcpOAuthCallback: resolvedMcpOAuthCallback,
          readPackageInventory,
          skillLockPath,
          send: sendToClient,
        },
        command,
        id,
      ),
      () => handleChatGptCommand({ chatgpt, callback: chatgptCallback, port: chatgptLoginPort, send: sendToClient }, command, id),
      () => handleBoardCommand(
        {
          boardRegistry,
          boardSync,
          startWork,
          startWorkView,
          cleanupView,
          resolveCleanup,
          suggestSyncRepos,
          send: sendToClient,
          origin: ws.data.commandOrigin,
        },
        command,
        id,
      ),
      () => handleProjectCommand(
        {
          store,
          updateManager,
          diffStore: resolvedDiffStore,
          analytics: resolvedAnalytics,
          refreshDiscovery,
          ensureProjectDirectory,
          resolveLocalPath,
          importClaudeSessionsFn: () => importClaudeSessions({ store }),
          importSessionsByIdsFn: (sessionIds) => importSessionsByIds({
            store,
            sessionIds,
            onSessionImported: (info) => followedSessionRegistry?.consider(info),
          }),
          openExternalFn: openExternal,
          terminals,
          deleteChat: (chatId) => deleteChatCascade(buildChatDeps(ws), chatId),
          boards: boardRegistry,
          push: pushManager,
          removeWorktree: (repoRoot, worktreePath) => removeWorktree(repoRoot, worktreePath, { force: true }),
          removeProjectKannaFiles,
          send: sendToClient,
          broadcastSidebar: () => broadcast.broadcastFilteredSnapshots({ includeSidebar: true }),
        },
        command,
        id,
      ),
      () => handleProjectPathsCommand(store, listProjectPaths, sendToClient, command, id),
      () => handleUploadDeleteCommand(store, deleteProjectUpload, sendToClient, command, id),
      () => handleProjectRouteCommand(projectRouter, sendToClient, command, id),
      () => handlePluginsCommand(resolvedPlugins, sendToClient, command, id),
      () => handlePushCommand(
        {
          pushManager,
          getPushDeviceId: () => ws.data.pushDeviceId,
          setPushDeviceId: (did) => { ws.data.pushDeviceId = did },
          send: sendToClient,
          broadcastPushConfig: () => broadcast.broadcastFilteredSnapshots({ includePushConfig: true }),
        },
        command,
        id,
      ),
      () => handleObservabilityCommand(
        { workflowRegistry, subagentTranscriptRegistry, store, send: sendToClient },
        command,
        id,
      ),
      () => command.type === "backgroundTasks.getOutput" && sendBackgroundTaskOutput(ws, command, id),
      () => handleGenUICommand(genuiDatasets, sendToClient, command, id),
      () => handleInboxCommand(inbox, inboxActions, sendToClient, command, id),
      () => handleServiceBusCommand(serviceBus, sendToClient, command, id),
      () => handleWebhooksCommand(
        webhooks,
        sendToClient,
        command,
        id,
        () => providerCatalogOf(catalogSourcesOf(resolvedAppSettings.getSnapshot())),
      ),
    ]
    for (const runHandler of handlers) {
      if (await runHandler()) return answered ? "answered" : "silent"
    }
    return "unclaimed"
  }

  function routingFailure(outcome: "unclaimed" | "silent", command: ClientCommand, id: string): ServerEnvelope {
    log.error(
      outcome === "unclaimed" ? "[ws-router] no handler claimed command" : "[ws-router] handler claimed command but sent no reply",
      { id, type: command.type },
    )
    const message = outcome === "unclaimed" ? unhandledCommandMessage(command.type) : silentCommandMessage(command.type)
    return { v: PROTOCOL_VERSION, type: "error", id, message }
  }

  async function handleCommand(ws: CommandConnection, message: Extract<ClientEnvelope, { type: "command" }>) {
    const { command, id } = message
    try {
      const outcome = await routeCommand(ws, command, id)
      if (outcome !== "answered") send(ws, routingFailure(outcome, command, id))
    } catch (error) {
      send(ws, describeCommandFailure(command, id, error instanceof Error ? error : String(error)))
    }
  }

  function rejectInvalidCommand(ws: CommandConnection, id: string, error: string) {
    log.warn("[ws-router] invalid command rejected", { id, message: error })
    send(ws, { v: PROTOCOL_VERSION, type: "error", id, message: error })
  }

  function describeCommandFailure(command: ClientCommand, id: string, error: Error | string): ServerEnvelope {
    const messageText = errorMessage(error)
    const logFn = error instanceof StaleStateError ? log.info : log.error
    logFn("[ws-router] command failed", {
      id,
      type: command.type,
      message: messageText,
    })
    return { v: PROTOCOL_VERSION, type: "error", id, message: messageText }
  }

  async function dispatchCommand(candidate: ClientCommand, origin?: CommandOrigin): Promise<ServerEnvelope> {
    const id = randomUUID()
    const validated = parseClientCommand(toJsonValue(candidate))
    if (!validated.ok) {
      log.warn("[ws-router] invalid command rejected", { id, message: validated.error })
      return { v: PROTOCOL_VERSION, type: "error", id, message: validated.error }
    }
    const command = validated.command
    const captured: ServerEnvelope[] = []
    const connection: CommandConnection = {
      data: { subscriptions: new Map(), snapshotSignatures: new Map(), originHost: "", commandOrigin: origin },
      send: (payload) => payload.length,
      onSent: (envelope) => { captured.push(envelope) },
    }
    try {
      const outcome = await routeCommand(connection, command, id)
      if (outcome !== "answered") return routingFailure(outcome, command, id)
    } catch (error) {
      return describeCommandFailure(command, id, error instanceof Error ? error : String(error))
    }
    const answer = captured.find((envelope) => envelope.id === id)
    return answer ?? routingFailure("silent", command, id)
  }

  function readSnapshot(topic: SubscriptionTopic): ServerEnvelope {
    return envelopeBuilder.createEnvelope(randomUUID(), topic)
  }

  return {
    dispatchCommand,
    readSnapshot,
    handleOpen(ws: ServerWebSocket<ClientState>) {
      broadcast.addSocket(ws)
    },
    handleClose(ws: ServerWebSocket<ClientState>) {
      if (ws.data.pushDeviceId) {
        pushManager.clearFocus(ws.data.pushDeviceId)
      }
      for (const dispose of ws.data.backgroundTaskWatchers?.values() ?? []) {
        dispose()
      }
      broadcast.removeSocket(ws)
    },
    broadcastSnapshots: () => broadcast.broadcastSnapshots(),
    broadcastChatAndSidebar: (chatId: string) => broadcast.broadcastChatAndSidebar(chatId),
    scheduleBroadcast: () => broadcast.scheduleBroadcast(),
    scheduleChatStateBroadcast: (chatId: string) => broadcast.scheduleChatStateBroadcast(chatId),
    pruneStaleEmptyChats: () => broadcast.maybePruneStaleEmptyChats(),
    pushFollowedSessions: () => broadcast.pushFollowedSessions(),
    pushCronJobs: () => broadcast.pushCronJobs(),
    pushWebhooks: () => broadcast.pushWebhooks(),
    pushInbox: () => {
      broadcast.pushInbox()
      const problemChats = [...(inbox?.unreadProblemChatIds() ?? [])].sort().join(",")
      if (problemChats === lastProblemChats) return
      lastProblemChats = problemChats
      broadcast.broadcastFilteredSnapshots({ includeSidebar: true }).catch((error) => {
        log.warn("[ws-router] sidebar refresh after an Inbox problem change failed", { error })
      })
    },
    pushServiceBus: () => broadcast.pushServiceBus(),
    async handleMessage(ws: ServerWebSocket<ClientState>, raw: string | Buffer | ArrayBuffer | Uint8Array) {
      const json: JsonValue | null = safeJsonParse(String(raw))
      if (json === null) {
        send(ws, { v: PROTOCOL_VERSION, type: "error", message: "Invalid JSON" })
        return
      }

      const parsed = parseClientEnvelope(json)
      if (parsed === null) {
        send(ws, { v: PROTOCOL_VERSION, type: "error", message: "Invalid envelope" })
        return
      }

      if (parsed.type === "subscribe") {
        const snapshotSignatures = ensureSnapshotSignatures(ws)
        ws.data.subscriptions.set(parsed.id, parsed.topic)
        snapshotSignatures.delete(parsed.id)
        if (parsed.topic.type === "background-task-output") {
          const dispose = backgroundTaskOutputRegistry?.addWatcher(parsed.topic.chatId, parsed.topic.taskId)
          if (dispose) {
            ws.data.backgroundTaskWatchers ??= new Map()
            ws.data.backgroundTaskWatchers.set(parsed.id, dispose)
          }
        }
        if (parsed.topic.type === "local-projects") {
          void refreshDiscovery().then(() => {
            if (ws.data.subscriptions.has(parsed.id)) {
              void broadcast.pushSnapshots(ws, { skipPrune: true })
            }
          })
          return
        }
        await broadcast.pushSnapshots(ws, { skipPrune: true })
        if (parsed.topic.type === "chat") broadcast.pushLatestLiveBlock(ws, parsed.id, parsed.topic.chatId)
        return
      }

      if (parsed.type === "unsubscribe") {
        const snapshotSignatures = ensureSnapshotSignatures(ws)
        const releasedTopic = ws.data.subscriptions.get(parsed.id)
        ws.data.subscriptions.delete(parsed.id)
        snapshotSignatures.delete(parsed.id)
        ws.data.chatOpSeqBySubId?.delete(parsed.id)
        const disposeWatcher = ws.data.backgroundTaskWatchers?.get(parsed.id)
        if (disposeWatcher) {
          disposeWatcher()
          ws.data.backgroundTaskWatchers!.delete(parsed.id)
        }
        send(ws, { v: PROTOCOL_VERSION, type: "ack", id: parsed.id })
        if (releasedTopic?.type === "chat") broadcast.releaseChatViewer(releasedTopic.chatId)
        return
      }

      const validated = parseClientCommand(parsed.command)
      if (!validated.ok) {
        rejectInvalidCommand(ws, parsed.id, validated.error)
        return
      }
      await handleCommand(ws, { v: PROTOCOL_VERSION, type: "command", id: parsed.id, command: validated.command })
    },
    dispose() {
      broadcast.dispose()
      unsubscribeMcpSources?.()
      unsubscribeChatGpt?.()
      resolvedMcpOAuthCallback.dispose()
      chatgptCallback.dispose()
    },
  }
}
