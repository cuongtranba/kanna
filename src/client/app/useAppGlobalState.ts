
import { useCallback, useEffect, useMemo, useRef } from "react"
import { useShallow } from "zustand/react/shallow"
import { type ChatNavigatorPort } from "#client/app/chatNavigator.ts"
import {
  isAppThemePreference,
  isChatSoundId,
  isChatSoundPreference,
  isDefaultProviderPreference,
  isEditorPreset,
  type AppSettingsPatch,
  type AppSettingsSnapshot, type ClaudeAuthSettings, type KeybindingsSnapshot, type LlmProviderSnapshot, type LlmProviderValidationResult, type PushConfigSnapshot, type UpdateInstallResult, type UpdateSnapshot } from "#shared/types.ts"
import type { AgentProvider, ChatDiffSnapshot, ChatSnapshot, CloudflareTunnelSettings, GitWorktree, LocalProjectsSnapshot, ProjectCommandsSnapshot, SidebarChatRow, SidebarData, StackSummary } from "#shared/types.ts"
import { allProjectGroups } from "#shared/sidebar-data.ts"
import { NEW_CHAT_COMPOSER_ID, useChatPreferencesStore } from "#client/stores/chatPreferencesStore.ts"
import { useNewSessionStore } from "#client/stores/newSessionStore.ts"
import { flyChatTitleToTab } from "#client/lib/motion/titleFlip.adapter.ts"
import { useRightSidebarStore } from "#client/stores/rightSidebarStore.ts"
import { useTerminalLayoutStore } from "#client/stores/terminalLayoutStore.ts"
import { selectEditorCommandTemplate, selectEditorPreset, useAppSettingsStore } from "#client/stores/appSettingsStore.ts"
import { useAppDialog } from "#client/components/ui/app-dialog.tsx"
import type { EditorOpenSettings, ImportSessionsByIdsResult, OpenExternalAction } from "#shared/protocol.ts"
import type { FollowedSessionsSnapshot } from "#shared/protocol.ts"
import type { CronJobsGlobalSnapshot } from "#shared/cron/types.ts"
import type { InboxSnapshot } from "#shared/inbox/types.ts"
import type { WebhooksSnapshot } from "#shared/webhooks/types.ts"
import type { McpSourcesSnapshot } from "#shared/mcp-sources/types.ts"
import type { ServiceBusStatus } from "#shared/service-bus/jetstream-config.ts"
import type { BeaconMintResult, BeaconUpdateResult } from "#shared/beacon-config.ts"
import type { BeaconsSnapshot } from "#shared/beacon-status.ts"
import type { PackageUpdateSnapshot } from "#shared/packages/types.ts"
import type { ChatPermissionPolicyOverride } from "#shared/permission-policy.ts"
import { useFollowedSessionsStore } from "#client/stores/followedSessionsStore.ts"
import { useCronJobsStore } from "#client/stores/cronJobsStore.ts"
import { useInboxStore } from "#client/stores/inboxStore.ts"
import { useWebhooksStore } from "#client/stores/webhooksStore.ts"
import { useMcpSourcesStore } from "#client/stores/mcpSourcesStore.ts"
import { useServiceBusStore } from "#client/stores/serviceBusStore.ts"
import { useChatGptStore } from "#client/stores/chatGptStore.ts"
import type { ChatGptOverview } from "#shared/chatgpt/types.schema.ts"
import { useBeaconsStore } from "#client/stores/beaconsStore.ts"
import { usePackageInventoryStore } from "#client/stores/packageInventoryStore.ts"
import { useOpenRouterModelsStore } from "#client/stores/openrouterModelsStore.ts"
import { useCodexModelsStore } from "#client/stores/codexModelsStore.ts"
import { gitSnapshotKey, useKannaStateStore } from "#client/stores/kannaStateStore.ts"
import { usePaneLayoutStore } from "#client/stores/paneLayoutStore.ts"
import { collectPanes } from "#client/lib/paneTree/index.ts"
import { useSlashCommandsStore } from "#client/stores/slashCommandsStore.ts"
import { errorMessage, onRejected } from "#shared/errors.ts"
import { clearCommandError, reportCommandFailure, surfaceCommandError, withCommandFeedback } from "#client/lib/commandFeedback.ts"
import { fileNameOfPath } from "#client/lib/pathUtils.ts"
import type { ProjectRequest } from "#client/lib/projectRequest.ts"
import { forgetDeletedLocally } from "#client/app/forgetDeletedLocally.ts"
import { adoptNewChat, leaveRemovedChats, useBulkArchiveChats } from "#client/app/chatLifecycle.ts"
import { runDetached } from "#client/lib/runDetached.ts"
import { runPendingAction } from "#client/stores/pendingActionsStore.ts"
import { decodeLegacyProviderDefaults, readPersistedZustandState } from "#client/app/legacyProviderDefaults.ts"
import type { StoragePort } from "#client/ports/storagePort.ts"
import type { DomPort } from "#client/ports/domPort.ts"
import type { TimerPort } from "#client/ports/timerPort.ts"
import type { ClipboardPort } from "#client/ports/clipboardPort.ts"
import { postAuthLogout, fetchAuthStatus } from "#client/api/auth.ts"
import { bindNotificationNavigation, bindPushDeviceIdentity } from "#client/app/pushClient.ts"
import type { KannaSocket, SocketStatus } from "#client/app/socket.ts"
import { useStackCommands, type StackCommands } from "#client/app/useStackCommands.ts"
import { deriveUpdateRestartActivity, sameDiffs, shouldPreserveExistingProjectDiffs, UpdateRestartRuntime } from "#client/app/appRuntime.ts"
import type { OpenLocalLinkTarget } from "#client/components/messages/shared.tsx"
import type { McpOAuthCompleteResult, McpOAuthStartResult } from "#shared/mcp-types.schema.ts"


export const LLM_PROVIDER_READ_KEY = "settings.readLlmProvider"
export const COMPOSE_CHAT_KEY = "chat.compose"
const LEGACY_THEME_STORAGE_KEY = "lever-theme"
const LEGACY_CHAT_SOUND_STORAGE_KEY = "chat-sound-preferences"
const LEGACY_TERMINAL_STORAGE_KEY = "terminal-preferences"
const LEGACY_CHAT_PREFERENCES_STORAGE_KEY = "chat-preferences"


function applyAppSettingsSnapshot(snapshot: AppSettingsSnapshot) {
  useAppSettingsStore.getState().setFromServer(snapshot)
  useChatPreferencesStore.getState().applyServerDefaults(snapshot.defaultProvider, snapshot.providerDefaults)
  clearCommandError()
}

function applyProjectCommandsSnapshotLocal(
  subscribedProjectId: string,
  snapshot: ProjectCommandsSnapshot | null,
): void {
  if (!snapshot || snapshot.projectId !== subscribedProjectId) return
  useSlashCommandsStore.getState().setForProject(snapshot.projectId, snapshot.commands)
}

function readLegacyBrowserSettingsPatch(storage: StoragePort): AppSettingsPatch | null {
  const patch: AppSettingsPatch = {}
  const theme = storage.getItem(LEGACY_THEME_STORAGE_KEY)
  if (isAppThemePreference(theme)) {
    patch.theme = theme
  }

  const chatSoundState = readPersistedZustandState(LEGACY_CHAT_SOUND_STORAGE_KEY, storage)
  const chatSoundPreference = chatSoundState?.chatSoundPreference
  if (isChatSoundPreference(chatSoundPreference)) {
    patch.chatSoundPreference = chatSoundPreference
  }
  const chatSoundId = chatSoundState?.chatSoundId
  if (isChatSoundId(chatSoundId)) {
    patch.chatSoundId = chatSoundId
  }

  const terminalState = readPersistedZustandState(LEGACY_TERMINAL_STORAGE_KEY, storage)
  if (terminalState) {
    patch.terminal = {}
    if (typeof terminalState.scrollbackLines === "number") {
      patch.terminal.scrollbackLines = terminalState.scrollbackLines
    }
    if (typeof terminalState.minColumnWidth === "number") {
      patch.terminal.minColumnWidth = terminalState.minColumnWidth
    }
    const editorPatch: NonNullable<AppSettingsPatch["editor"]> = {}
    const editorPreset = terminalState.editorPreset
    if (isEditorPreset(editorPreset)) {
      editorPatch.preset = editorPreset
    }
    if (typeof terminalState.editorCommandTemplate === "string") {
      editorPatch.commandTemplate = terminalState.editorCommandTemplate
    }
    if (Object.keys(editorPatch).length > 0) {
      patch.editor = editorPatch
    }
  }

  const chatPreferencesState = readPersistedZustandState(LEGACY_CHAT_PREFERENCES_STORAGE_KEY, storage)
  const defaultProvider = chatPreferencesState?.defaultProvider
  if (isDefaultProviderPreference(defaultProvider)) {
    patch.defaultProvider = defaultProvider
  }
  const legacyProviderDefaults = chatPreferencesState
    ? decodeLegacyProviderDefaults(chatPreferencesState.providerDefaults)
    : null
  if (legacyProviderDefaults) {
    patch.providerDefaults = legacyProviderDefaults
  }

  patch.browserSettingsMigrated = true
  return Object.keys(patch).length > 1 ? patch : null
}

function clearLegacyBrowserSettings(storage: StoragePort) {
  storage.removeItem(LEGACY_THEME_STORAGE_KEY)
  storage.removeItem(LEGACY_CHAT_SOUND_STORAGE_KEY)
  storage.removeItem(LEGACY_TERMINAL_STORAGE_KEY)
  storage.removeItem(LEGACY_CHAT_PREFERENCES_STORAGE_KEY)
}



export function applySidebarProjectOrder(
  projectGroups: SidebarData["projectGroups"],
  projectIds: string[] | null | undefined
) {
  if (!projectIds?.length || projectGroups.length <= 1) {
    return projectGroups
  }

  const indexByProjectId = new Map(projectGroups.map((group, index) => [group.groupKey, index]))
  const seen = new Set<string>()
  const orderedGroups = projectIds
    .map((projectId) => {
      if (seen.has(projectId)) {
        return null
      }
      seen.add(projectId)
      const index = indexByProjectId.get(projectId)
      return index === undefined ? null : projectGroups[index]
    })
    .filter((group): group is SidebarData["projectGroups"][number] => Boolean(group))

  if (orderedGroups.length === 0) {
    return projectGroups
  }

  const nextProjectGroups = [
    ...orderedGroups,
    ...projectGroups.filter((group) => !seen.has(group.groupKey)),
  ]

  return nextProjectGroups.every((group, index) => group === projectGroups[index])
    ? projectGroups
    : nextProjectGroups
}

export function getProjectIdForChat(
  projectGroups: SidebarData["projectGroups"],
  chatId: string | null,
): string | null {
  if (!chatId) return null
  return projectGroups.find((group) => group.chats.some((chat) => chat.chatId === chatId))?.groupKey ?? null
}

export function getMostRecentProjectProvider(
  projectGroups: SidebarData["projectGroups"],
  projectId: string,
): AgentProvider | null {
  const group = projectGroups.find((g) => g.groupKey === projectId)
  if (!group) return null
  const providerFromHistory = group.chats.find((c) => c.provider != null)?.provider ?? null
  return providerFromHistory ?? group.sourceProvider ?? null
}

export type StartChatIntent =
  | { kind: "project_id"; projectId: string }
  | { kind: "local_path"; localPath: string }
  | { kind: "project_request"; project: ProjectRequest }

export function resolveComposeIntent(params: {
  selectedProjectId: string | null
  sidebarProjectId?: string | null
  fallbackLocalProjectPath?: string | null
}): StartChatIntent | null {
  const projectId = params.selectedProjectId ?? params.sidebarProjectId ?? null
  if (projectId) {
    return { kind: "project_id", projectId }
  }

  if (params.fallbackLocalProjectPath) {
    return { kind: "local_path", localPath: params.fallbackLocalProjectPath }
  }

  return null
}


export interface AppGlobalState extends StackCommands {
  socket: KannaSocket
  routeChatId: string | null
  sidebarData: SidebarData
  localProjects: LocalProjectsSnapshot | null
  updateSnapshot: UpdateSnapshot | null
  keybindings: KeybindingsSnapshot | null
  pushConfig: PushConfigSnapshot | null
  llmProvider: LlmProviderSnapshot | null
  connectionStatus: SocketStatus
  sidebarReady: boolean
  uiRestartActive: boolean
  uiRestartLabel: string
  localProjectsReady: boolean
  commandError: string | null
  startingLocalPath: string | null
  sidebarOpen: boolean
  sidebarCollapsed: boolean
  addProjectModalOpen: boolean
  stacks: StackSummary[]
  openSidebar: () => void
  closeSidebar: () => void
  collapseSidebar: () => void
  openAddProjectModal: () => void
  closeAddProjectModal: () => void
  handleCreateChat: (projectId: string) => Promise<void>
  handleForkChat: (chat: SidebarChatRow) => Promise<void>
  handleOpenLocalProject: (localPath: string) => Promise<void>
  handleCreateProject: (project: ProjectRequest) => Promise<void>
  handleCheckForUpdates: (options?: { force?: boolean }) => Promise<void>
  handleInstallUpdate: (version?: string) => Promise<void>
  handleForceReload: () => Promise<void>
  handleReadAppSettings: () => Promise<void>
  handleWriteAppSettings: (patch: AppSettingsPatch) => Promise<void>
  handleTestMcpServer: (id: string) => Promise<void>
  handleMintBeaconPairingCode: () => Promise<BeaconMintResult>
  handleUpdateBeacon: (beaconId: string) => Promise<BeaconUpdateResult>
  handleStartMcpOAuth: (id: string) => Promise<McpOAuthStartResult>
  handleCompleteMcpOAuth: (id: string, callbackUrl: string) => Promise<McpOAuthCompleteResult>
  handleSetChatPolicyOverride: (chatId: string, policyOverride: ChatPermissionPolicyOverride | null) => Promise<void>
  handleWriteCloudflareTunnel: (patch: Partial<CloudflareTunnelSettings>) => Promise<void>
  handleWriteClaudeAuth: (patch: Partial<ClaudeAuthSettings>) => Promise<void>
  handleTestOAuthToken: (token: string, baseUrl?: string) => Promise<{ ok: boolean; error: string | null }>
  handleReadLlmProvider: () => Promise<void>
  handleWriteLlmProvider: (value: Pick<LlmProviderSnapshot, "provider" | "apiKey" | "model" | "baseUrl">) => Promise<void>
  handleValidateLlmProvider: (value: Pick<LlmProviderSnapshot, "provider" | "apiKey" | "model" | "baseUrl">) => Promise<LlmProviderValidationResult>
  handleSignOut: () => Promise<void>
  handleRenameChat: (chat: SidebarChatRow) => Promise<void>
  handleArchiveChat: (chat: SidebarChatRow) => Promise<void>
  handleOpenArchivedChat: (chatId: string) => Promise<void>
  handleDeleteChat: (chat: SidebarChatRow) => Promise<void>
  handleArchiveBulkChats: (chatIds: string[]) => Promise<void>
  handleDeleteBulkChats: (chatIds: string[]) => Promise<boolean>
  handleHideProject: (projectId: string) => Promise<void>
  handleDeleteProject: (projectId: string) => Promise<void>
  handleToggleProjectStar: (projectId: string, starred: boolean) => Promise<void>
  handleToggleChatPin: (chatId: string, pinned: boolean) => Promise<void>
  handleReorderProjectGroups: (projectIds: string[]) => Promise<void>
  handleCreateStackChat:(primaryProjectId: string, stackId: string, stackBindings: Array<{ projectId: string; worktreePath: string; role: "primary" | "additional" }>) => Promise<void>
  handleListStackWorktrees: (projectId: string) => Promise<GitWorktree[]>
  importClaudeSessions: () => Promise<{ imported: number; updated: number; skipped: number; failed: number; newProjects: number }>
  importClaudeSession: (sessionIds: string[]) => Promise<ImportSessionsByIdsResult>
  handleCopyPath: (localPath: string) => Promise<void>
  handleOpenExternal: (action: OpenExternalAction, editor?: EditorOpenSettings) => Promise<void>
  handleOpenExternalPath: (action: "open_finder" | "open_editor", localPath: string) => Promise<void>
  handleOpenLocalLink: (target: OpenLocalLinkTarget, action?: OpenExternalAction, editor?: EditorOpenSettings) => Promise<void>
  handleCompose: () => void
  chatNavigator: ChatNavigatorPort
}


export function useAppGlobalState(
  socket: KannaSocket,
  localStore: StoragePort,
  sessStore: StoragePort,
  dom: DomPort,
  timer: TimerPort,
  clipboard: ClipboardPort,
  activeChatId: string | null,
  runtime: ChatSnapshot["runtime"] | null,
  chatNavigator: ChatNavigatorPort,
): AppGlobalState {
  const dialog = useAppDialog()


  const sidebarData = useKannaStateStore((state) => state.sidebarData)
  const optimisticSidebarProjectOrder = useKannaStateStore((state) => state.optimisticSidebarProjectOrder)
  const localProjects = useKannaStateStore((state) => state.localProjects)
  const updateSnapshot = useKannaStateStore((state) => state.updateSnapshot)
  const uiRestartPhase = useKannaStateStore((state) => state.uiRestartPhase)
  const keybindings = useKannaStateStore((state) => state.keybindings)
  const appSettings = useAppSettingsStore((state) => state.settings)
  const pushConfig = useKannaStateStore((state) => state.pushConfig)
  const llmProvider = useKannaStateStore((state) => state.llmProvider)
  const connectionStatus = useKannaStateStore((state) => state.connectionStatus)
  const sidebarReady = useKannaStateStore((state) => state.sidebarReady)
  const localProjectsReady = useKannaStateStore((state) => state.localProjectsReady)
  const sidebarOpen = useKannaStateStore((state) => state.sidebarOpen)
  const sidebarCollapsed = useKannaStateStore((state) => state.sidebarCollapsed)
  const addProjectModalOpen = useKannaStateStore((state) => state.addProjectModalOpen)
  const commandError = useKannaStateStore((state) => state.commandError)
  const startingLocalPath = useKannaStateStore((state) => state.startingLocalPath)
  const selectedProjectId = useKannaStateStore((state) => state.selectedProjectId)
  const openChatTabIds = usePaneLayoutStore(
    useShallow((state) =>
      collectPanes(state.layout.root)
        .flatMap((pane) => pane.tabs)
        .flatMap((tab) => (tab.target.kind === "chat" ? [tab.target.chatId] : [])),
    ),
  )
  const runtimeProjectId = runtime?.projectId ?? null


  const updateRestartRuntimeRef = useRef<UpdateRestartRuntime | null>(null)

  useEffect(() => {
    const rt = new UpdateRestartRuntime(
      {
        storage: sessStore,
        dom,
        timer,
        onSnapshot: (snap) => {
          useKannaStateStore.getState().setUiRestartPhase(snap.phase)
        },
      },
      {
        isServerReady: async () => (await fetchAuthStatus()).kind === "ok",
      },
    )
    updateRestartRuntimeRef.current = rt
    return () => {
      rt.close()
      updateRestartRuntimeRef.current = null
    }
  }, [dom, sessStore, timer])

  useEffect(() => {
    updateRestartRuntimeRef.current?.dispatch({
      kind: "update_status_changed",
      updateStatus: updateSnapshot?.status,
    })
  }, [updateSnapshot?.status])

  useEffect(() => {
    const rt = updateRestartRuntimeRef.current
    if (!rt || !updateSnapshot?.reloadRequestedAt) return
    rt.dispatch({
      kind: "reload_requested",
      reloadRequestedAt: updateSnapshot.reloadRequestedAt,
      lastHandled: UpdateRestartRuntime.getLastHandledReloadRequest(sessStore),
    })
  }, [sessStore, updateSnapshot?.reloadRequestedAt])

  useEffect(() => {
    updateRestartRuntimeRef.current?.dispatch({
      kind: "connection_status_changed",
      connectionStatus,
    })
  }, [connectionStatus])

  const runRestartCommand = useCallback(async (
    send: () => Promise<UpdateInstallResult>,
    failure: { title: string; description: string },
  ) => {
    updateRestartRuntimeRef.current?.dispatch({ kind: "update_initiated" })
    const result = await surfaceCommandError(send)
    if (!result?.ok) updateRestartRuntimeRef.current?.dispatch({ kind: "aborted" })
    if (!result) return
    if (!result.ok) {
      await dialog.alert({
        title: result.userTitle ?? failure.title,
        description: result.userMessage ?? failure.description,
        closeLabel: "OK",
      })
      return
    }
    if (result.action === "reload") dom.reload()
  }, [dialog, dom])

  const orderedProjectGroups = useMemo(
    () => applySidebarProjectOrder(sidebarData.projectGroups, optimisticSidebarProjectOrder),
    [optimisticSidebarProjectOrder, sidebarData.projectGroups]
  )

  const resolvedSidebarData = useMemo(
    () => (orderedProjectGroups === sidebarData.projectGroups ? sidebarData : { ...sidebarData, projectGroups: orderedProjectGroups }),
    [sidebarData, orderedProjectGroups]
  )

  const sidebarProjectGroups = useMemo(() => allProjectGroups(resolvedSidebarData), [resolvedSidebarData])

  const fallbackLocalProjectPath = localProjects?.projects[0]?.localPath ?? null


  useEffect(() => socket.onStatus((status) => useKannaStateStore.getState().setConnectionStatus(status)), [socket])
  useEffect(() => bindPushDeviceIdentity(socket, { storage: localStore }), [socket, localStore])
  useEffect(() => socket.onStatus((status) => { if (status !== "connected") useCronJobsStore.getState().markUnconfirmed() }), [socket])
  useEffect(() => bindNotificationNavigation(dom), [dom])

  useEffect(() => {
    return socket.subscribe<SidebarData>({ type: "sidebar" }, (snapshot) => {
      const store = useKannaStateStore.getState()
      store.setSidebarData(snapshot)
      store.setOptimisticSidebarProjectOrder((current) => (
        current && applySidebarProjectOrder(snapshot.projectGroups, current) === snapshot.projectGroups
          ? null
          : current
      ))
      store.setSidebarReady(true)
      clearCommandError()
    })
  }, [socket])

  useEffect(() => {
    return socket.subscribe<LocalProjectsSnapshot>({ type: "local-projects" }, (snapshot) => {
      const store = useKannaStateStore.getState()
      store.setLocalProjects(snapshot)
      store.setLocalProjectsReady(true)
      clearCommandError()
    })
  }, [socket])

  useEffect(() => {
    return socket.subscribe<UpdateSnapshot>({ type: "update" }, (snapshot) => {
      const store = useKannaStateStore.getState()
      store.setUpdateSnapshot(snapshot)
      clearCommandError()
    })
  }, [socket])

  useEffect(() => {
    return socket.subscribe<KeybindingsSnapshot>({ type: "keybindings" }, (snapshot) => {
      const store = useKannaStateStore.getState()
      store.setKeybindings(snapshot)
      clearCommandError()
    })
  }, [socket])

  useEffect(() => {
    return socket.subscribe<AppSettingsSnapshot>({ type: "app-settings" }, (snapshot) => {
      applyAppSettingsSnapshot(snapshot)
    })
  }, [socket])

  useEffect(() => {
    return socket.subscribe<PushConfigSnapshot>({ type: "push-config" }, (snapshot) => {
      useKannaStateStore.getState().setPushConfig(snapshot)
    })
  }, [socket])

  useEffect(() => {
    return socket.subscribe<FollowedSessionsSnapshot>({ type: "followed-sessions" }, (snapshot) => {
      useFollowedSessionsStore.getState().setFollowed(snapshot.chatIds)
    })
  }, [socket])

  useEffect(() => {
    return socket.subscribe<CronJobsGlobalSnapshot>({ type: "cron-jobs" }, (snapshot) => {
      useCronJobsStore.getState().setRows(snapshot.rows)
    })
  }, [socket])

  useEffect(() => {
    return socket.subscribe<WebhooksSnapshot>({ type: "webhooks" }, (snapshot) => {
      useWebhooksStore.getState().setHooks(snapshot.hooks)
    })
  }, [socket])

  useEffect(() => {
    const unsubscribes = [
      socket.subscribe<InboxSnapshot>({ type: "inbox" }, (snapshot) => { useInboxStore.getState().applySnapshot(snapshot) }),
      socket.subscribe<McpSourcesSnapshot>({ type: "mcp-sources" }, (snapshot) => { useMcpSourcesStore.getState().setStatuses(snapshot.sources) }),
      socket.subscribe<ServiceBusStatus>({ type: "service-bus" }, (status) => { useServiceBusStore.getState().setStatus(status) }),
      socket.subscribe<ChatGptOverview>({ type: "chatgpt" }, (overview) => { useChatGptStore.getState().setOverview(overview) }),
    ]
    return () => { for (const unsubscribe of unsubscribes) unsubscribe() }
  }, [socket])

  useEffect(() => {
    return socket.subscribe<BeaconsSnapshot>({ type: "beacons" }, (snapshot) => {
      useBeaconsStore.getState().setRows(snapshot.beacons)
    })
  }, [socket])

  useEffect(() => {
    return socket.subscribe<PackageUpdateSnapshot>({ type: "package-updates" }, (snapshot) => {
      usePackageInventoryStore.getState().setUpdateSnapshot(snapshot)
    })
  }, [socket])


  useEffect(() => {
    const ids = new Set<string>()
    const gitTargets = new Map<string, { projectId: string; chatId?: string }>()
    for (const chatId of openChatTabIds) {
      const chatProjectId = getProjectIdForChat(sidebarProjectGroups, chatId)
      if (!chatProjectId) continue
      ids.add(chatProjectId)
      gitTargets.set(gitSnapshotKey(chatProjectId, chatId), { projectId: chatProjectId, chatId })
    }
    if (selectedProjectId) ids.add(selectedProjectId)
    if (runtimeProjectId) ids.add(runtimeProjectId)
    for (const projectId of ids) {
      if (!gitTargets.has(projectId)) gitTargets.set(projectId, { projectId })
    }

    if (ids.size === 0) return

    const cleanups: (() => void)[] = []

    gitTargets.forEach(({ projectId, chatId }, key) => {
      cleanups.push(
        socket.subscribe<ChatDiffSnapshot | null>(
          { type: "project-git", projectId, ...(chatId === undefined ? {} : { chatId }) },
          (snapshot) => {
            useKannaStateStore.getState().setDiffSnapshotsByKey((current) => {
              const nextDiffs = snapshot ?? null
              if (shouldPreserveExistingProjectDiffs(current[key] ?? null, nextDiffs)) return current
              if (sameDiffs(current[key] ?? null, nextDiffs)) return current
              return { ...current, [key]: nextDiffs }
            })
            clearCommandError()
          },
        ),
      )
    })

    ids.forEach((projectId) => {
      cleanups.push(
        socket.subscribe<ProjectCommandsSnapshot>(
          { type: "project-commands", projectId },
          (snapshot) => { applyProjectCommandsSnapshotLocal(projectId, snapshot) },
        ),
      )
    })

    return () => { cleanups.forEach((fn) => fn()) }
  }, [openChatTabIds, sidebarProjectGroups, runtimeProjectId, selectedProjectId, socket])


  useEffect(() => {
    if (connectionStatus !== "connected") return
    void socket.command({ type: "update.check", force: true }).catch(onRejected(reportCommandFailure))
  }, [connectionStatus, socket])


  useEffect(() => {
    function handleWindowFocus() {
      if (!updateSnapshot?.lastCheckedAt) return
      if (Date.now() - updateSnapshot.lastCheckedAt <= 60 * 60 * 1000) return
      void socket.command({ type: "update.check" }).catch(onRejected(reportCommandFailure))
    }

    return dom.addWindowListener("focus", handleWindowFocus)
  }, [dom, socket, updateSnapshot?.lastCheckedAt])

  useEffect(() => {
    function handleFocusSignal() {
      useKannaStateStore.getState().incrementFocusEpoch()
    }

    const cleanupFocus = dom.addWindowListener("focus", handleFocusSignal)
    const cleanupVisibility = dom.addDocumentListener("visibilitychange", handleFocusSignal)

    return () => {
      cleanupFocus()
      cleanupVisibility()
    }
  }, [dom])


  const handleReadAppSettings = useCallback(async () => {
    useAppSettingsStore.getState().setHydrationStatus("loading")
    const snapshot = await surfaceCommandError(() => socket.command({ type: "settings.readAppSettings" }))
    if (snapshot) {
      applyAppSettingsSnapshot(snapshot)
    } else {
      useAppSettingsStore.getState().setHydrationStatus("error")
    }
  }, [socket])

  const handleReadLlmProvider = useCallback(async () => {
    const snapshot = await surfaceCommandError(() => socket.command({ type: "settings.readLlmProvider" }))
    if (snapshot) useKannaStateStore.getState().setLlmProvider(snapshot)
  }, [socket])

  useEffect(() => {
    if (connectionStatus !== "connected") return
    runDetached("read app settings", handleReadAppSettings())
  }, [connectionStatus, handleReadAppSettings])

  useEffect(() => {
    if (connectionStatus !== "connected") return
    useOpenRouterModelsStore.getState().setLoading()
    void socket
      .command({ type: "settings.listOpenRouterModels" })
      .then((models) => useOpenRouterModelsStore.getState().setModels(models))
      .catch(onRejected((error) => useOpenRouterModelsStore.getState().setError(error.message)))
    runDetached("list codex models", socket
      .command({ type: "settings.listCodexModels" })
      .then((catalog) => useCodexModelsStore.getState().setCatalog(catalog)))
  }, [connectionStatus, socket])

  const writeAppSettings = useCallback(async (optimistic: AppSettingsPatch, send: () => Promise<AppSettingsSnapshot>) => {
    try {
      useAppSettingsStore.getState().applyOptimisticPatch(optimistic)
      applyAppSettingsSnapshot(await withCommandFeedback(send))
    } catch (error) {
      await handleReadAppSettings()
      throw error
    }
  }, [handleReadAppSettings])

  const handleWriteAppSettings = useCallback(
    (patch: AppSettingsPatch) => writeAppSettings(patch, () => socket.command({ type: "settings.writeAppSettingsPatch", patch })),
    [socket, writeAppSettings],
  )

  useEffect(() => {
    if (connectionStatus !== "connected") return
    if (appSettings?.browserSettingsMigrated !== false) return
    const patch = readLegacyBrowserSettingsPatch(localStore)
    if (!patch) return
    runDetached(
      "migrate legacy browser settings",
      handleWriteAppSettings(patch).then(() => clearLegacyBrowserSettings(localStore)),
    )
  }, [appSettings?.browserSettingsMigrated, connectionStatus, handleWriteAppSettings, localStore])

  useEffect(() => {
    if (connectionStatus !== "connected") return
    runPendingAction(LLM_PROVIDER_READ_KEY, handleReadLlmProvider)
  }, [connectionStatus, handleReadLlmProvider])


  useEffect(() => {
    if (selectedProjectId) return
    const firstGroup = sidebarProjectGroups[0]
    if (firstGroup) {
      useKannaStateStore.getState().setSelectedProjectId(firstGroup.groupKey)
    }
  }, [selectedProjectId, sidebarProjectGroups])


  const handleTestMcpServer = useCallback(async (id: string) => {
    await withCommandFeedback(() => socket.command({ type: "settings.testMcpServer", id }))
  }, [socket])

  const handleMintBeaconPairingCode = useCallback(async (): Promise<BeaconMintResult> => {
    try {
      return await socket.command({ type: "beacons.mintPairingCode" })
    } catch (error) {
      return { ok: false, error: errorMessage(error) }
    }
  }, [socket])

  const handleUpdateBeacon = useCallback(async (beaconId: string): Promise<BeaconUpdateResult> => {
    try {
      return await socket.command({ type: "beacons.update", beaconId })
    } catch (error) {
      return { ok: false, error: errorMessage(error) }
    }
  }, [socket])

  const handleStartMcpOAuth = useCallback(async (id: string): Promise<McpOAuthStartResult> => {
    try {
      return await withCommandFeedback(() => socket.command({ type: "settings.startMcpOAuth", id }))
    } catch (error) {
      return { ok: false, error: errorMessage(error) }
    }
  }, [socket])

  const handleCompleteMcpOAuth = useCallback(async (id: string, callbackUrl: string): Promise<McpOAuthCompleteResult> => {
    try {
      return await withCommandFeedback(() => socket.command({ type: "settings.completeMcpOAuth", id, callbackUrl }))
    } catch (error) {
      return { ok: false, error: errorMessage(error) }
    }
  }, [socket])

  const handleSetChatPolicyOverride = useCallback(async (chatId: string, policyOverride: ChatPermissionPolicyOverride | null) => {
    await withCommandFeedback(() => socket.command({ type: "chat.setPolicyOverride", chatId, policyOverride }))
  }, [socket])

  const handleWriteCloudflareTunnel = useCallback(
    (patch: Partial<CloudflareTunnelSettings>) => writeAppSettings(
      { cloudflareTunnel: patch },
      () => socket.command({ type: "appSettings.setCloudflareTunnel", patch }),
    ),
    [socket, writeAppSettings],
  )

  const handleWriteClaudeAuth = useCallback(
    (patch: Partial<ClaudeAuthSettings>) => writeAppSettings(
      { claudeAuth: patch },
      () => socket.command({ type: "appSettings.setClaudeAuth", patch }),
    ),
    [socket, writeAppSettings],
  )

  const handleTestOAuthToken = useCallback(async (token: string, baseUrl?: string) => {
    return await socket.command({
      type: "appSettings.testOAuthToken",
      token,
      baseUrl,
    })
  }, [socket])

  const handleWriteLlmProvider = useCallback(async (
    value: Pick<LlmProviderSnapshot, "provider" | "apiKey" | "model" | "baseUrl">
  ) => {
    const snapshot = await withCommandFeedback(() => socket.command({
      type: "settings.writeLlmProvider",
      provider: value.provider,
      apiKey: value.apiKey,
      model: value.model,
      baseUrl: value.baseUrl,
    }))
    useKannaStateStore.getState().setLlmProvider(snapshot)
  }, [socket])

  const handleValidateLlmProvider = useCallback(async (
    value: Pick<LlmProviderSnapshot, "provider" | "apiKey" | "model" | "baseUrl">
  ) => {
    return await socket.command({
      type: "settings.validateLlmProvider",
      provider: value.provider,
      apiKey: value.apiKey,
      model: value.model,
      baseUrl: value.baseUrl,
    })
  }, [socket])

  const handleSignOut = useCallback(async () => {
    await surfaceCommandError(async () => {
      await postAuthLogout()
      dom.reload()
    })
  }, [dom])


  const handleCheckForUpdates = useCallback(async (options?: { force?: boolean }) => {
    await surfaceCommandError(() => socket.command({ type: "update.check", force: options?.force }))
  }, [socket])

  const handleInstallUpdate = useCallback(
    (version?: string) => runRestartCommand(
      () => socket.command({ type: "update.install", version }),
      { title: "Update failed", description: "Kanna could not install the update. Try again later." },
    ),
    [runRestartCommand, socket],
  )

  const handleForceReload = useCallback(
    () => runRestartCommand(
      () => socket.command({ type: "update.reload" }),
      { title: "Re-deploy failed", description: "Kanna could not re-deploy. Try again later." },
    ),
    [runRestartCommand, socket],
  )


  const createChatForProject = useCallback(async (projectId: string) => {
    const chatPreferences = useChatPreferencesStore.getState()
    const sourceComposerState = activeChatId
      ? chatPreferences.getComposerState(activeChatId)
      : chatPreferences.getComposerState(NEW_CHAT_COMPOSER_ID)

    const providerHint =
      chatPreferences.defaultProvider === "last_used"
        ? getMostRecentProjectProvider(sidebarProjectGroups, projectId)
        : null

    const result = await socket.command({ type: "chat.create", projectId })
    useNewSessionStore.getState().markSpawned(result.chatId)
    runDetached("fly chat title to tab", flyChatTitleToTab(result.chatId))
    adoptNewChat(chatNavigator, { chatId: result.chatId, projectId, sourceState: sourceComposerState, providerHint, project: sidebarProjectGroups.find((group) => group.groupKey === projectId) })
  }, [activeChatId, chatNavigator, sidebarProjectGroups, socket])

  const resolveProjectIdForStartChat = useCallback(async (intent: StartChatIntent): Promise<{ projectId: string; localPath?: string }> => {
    if (intent.kind === "project_id") {
      return { projectId: intent.projectId }
    }

    if (intent.kind === "local_path") {
      const result = await socket.command({ type: "project.open", localPath: intent.localPath })
      return { projectId: result.projectId, localPath: intent.localPath }
    }

    const result = await socket.command(
      intent.project.mode === "new"
        ? { type: "project.create", localPath: intent.project.localPath, title: intent.project.title }
        : { type: "project.open", localPath: intent.project.localPath }
    )
    return { projectId: result.projectId, localPath: intent.project.localPath }
  }, [socket])

  const startChatFromIntent = useCallback(async (intent: StartChatIntent) => {
    let localPath: string | null
    if (intent.kind === "project_id") {
      localPath = null
    } else if (intent.kind === "local_path") {
      localPath = intent.localPath
    } else {
      localPath = intent.project.localPath
    }
    if (localPath) {
      useKannaStateStore.getState().setStartingLocalPath(localPath)
    }
    await surfaceCommandError(async () => {
      const { projectId } = await resolveProjectIdForStartChat(intent)
      await createChatForProject(projectId)
    })
    useKannaStateStore.getState().setStartingLocalPath(null)
  }, [createChatForProject, resolveProjectIdForStartChat])

  const handleCreateChat = useCallback(async (projectId: string) => {
    await startChatFromIntent({ kind: "project_id", projectId })
  }, [startChatFromIntent])

  const handleForkChat = useCallback(async (chat: SidebarChatRow) => {
    await surfaceCommandError(async () => {
      const result = await socket.command({
        type: "chat.fork",
        chatId: chat.chatId,
      })
      adoptNewChat(chatNavigator, {
        chatId: result.chatId,
        sourceState: useChatPreferencesStore.getState().getComposerState(chat.chatId),
      })
    })
  }, [chatNavigator, socket])

  const handleOpenLocalProject = useCallback(async (localPath: string) => {
    await startChatFromIntent({ kind: "local_path", localPath })
  }, [startChatFromIntent])

  const handleCreateProject = useCallback(async (project: ProjectRequest) => {
    await startChatFromIntent({ kind: "project_request", project })
  }, [startChatFromIntent])

  const handleRenameChat = useCallback(async (chat: SidebarChatRow) => {
    const title = await dialog.prompt({
      title: "Rename Chat",
      initialValue: chat.title,
      confirmLabel: "Rename",
    })
    if (!title || title === chat.title) return
    await surfaceCommandError(() => socket.command({ type: "chat.rename", chatId: chat.chatId, title }))
  }, [dialog, socket])

  const handleDeleteChat = useCallback(async (chat: SidebarChatRow) => {
    const confirmed = await dialog.confirm({
      title: "Delete Chat",
      description: `Delete "${chat.title}"? This cannot be undone.`,
      confirmLabel: "Delete",
      confirmVariant: "destructive",
    })
    if (!confirmed) return
    await surfaceCommandError(async () => {
      await socket.command({ type: "chat.delete", chatId: chat.chatId })
      forgetDeletedLocally({ chatIds: [chat.chatId] })
      leaveRemovedChats([chat.chatId], activeChatId, sidebarProjectGroups, chatNavigator)
    })
  }, [activeChatId, chatNavigator, dialog, sidebarProjectGroups, socket])

  const handleDeleteBulkChats = useCallback(async (chatIds: string[]) => {
    if (!chatIds.length) return false
    const n = chatIds.length
    const ok = await dialog.confirm({ title: "Delete Chats", description: `Delete ${n} chat${n === 1 ? "" : "s"}? This cannot be undone.`, confirmLabel: "Delete", confirmVariant: "destructive" })
    if (!ok) return false
    await surfaceCommandError(async () => {
      for (const chatId of chatIds) {
        await socket.command({ type: "chat.delete", chatId })
        forgetDeletedLocally({ chatIds: [chatId] })
      }
      leaveRemovedChats(chatIds, activeChatId, sidebarProjectGroups, chatNavigator)
    })
    return true
  }, [activeChatId, chatNavigator, dialog, sidebarProjectGroups, socket])

  const handleArchiveChat = useCallback(async (chat: SidebarChatRow) => {
    await surfaceCommandError(async () => {
      await socket.command({ type: "chat.archive", chatId: chat.chatId })
      leaveRemovedChats([chat.chatId], activeChatId, sidebarProjectGroups, chatNavigator)
    })
  }, [activeChatId, chatNavigator, sidebarProjectGroups, socket])

  const handleArchiveBulkChats = useBulkArchiveChats(socket, chatNavigator, activeChatId, sidebarProjectGroups)

  const handleOpenArchivedChat = useCallback(async (chatId: string) => {
    useKannaStateStore.getState().setPendingChatId(chatId)
    try {
      await withCommandFeedback(() => socket.command({ type: "chat.unarchive", chatId }))
      chatNavigator.openChat(chatId)
    } catch {
      useKannaStateStore.getState().setPendingChatId(null)
    }
  }, [chatNavigator, socket])

  const forgetProjectLayout = useCallback((projectId: string) => {
    useTerminalLayoutStore.getState().clearProject(projectId)
    useRightSidebarStore.getState().clearProject(projectId)
    if (runtimeProjectId === projectId) {
      chatNavigator.closeChat()
    }
  }, [chatNavigator, runtimeProjectId])

  const handleHideProject = useCallback(async (projectId: string) => {
    await surfaceCommandError(async () => {
      await socket.command({ type: "project.remove", projectId })
      forgetProjectLayout(projectId)
    })
  }, [forgetProjectLayout, socket])

  const handleDeleteProject = useCallback(async (projectId: string) => {
    const group = sidebarProjectGroups.find((candidate) => candidate.groupKey === projectId)
    const name = group ? fileNameOfPath(group.localPath) : "this project"
    const chatIds = [...(group?.chats ?? []), ...(group?.archivedChats ?? [])].map((chat) => chat.chatId)
    const confirmed = await dialog.confirm({
      title: "Delete Project",
      description: `Delete "${name}" and everything Kanna stored for it: ${chatIds.length} chat${chatIds.length === 1 ? "" : "s"} (archived included), boards and their worktrees, share links, and the attachments in .kanna inside the folder. Your own files in the folder are not touched. This cannot be undone.`,
      confirmLabel: "Delete",
      confirmVariant: "destructive",
    })
    if (!confirmed) return
    const result = await surfaceCommandError(() => socket.command({ type: "project.delete", projectId }))
    if (!result) return
    forgetProjectLayout(projectId)
    forgetDeletedLocally({ chatIds, boardIds: result.deletedBoardIds, projectId })
    if (result.failures.length > 0) {
      reportCommandFailure(new Error(`Project deleted, but some data could not be removed: ${result.failures.join("; ")}`))
    }
  }, [dialog, forgetProjectLayout, sidebarProjectGroups, socket])

  const handleToggleProjectStar = useCallback(async (projectId: string, starred: boolean) => {
    await surfaceCommandError(() => socket.command({ type: "project.setStar", projectId, starred }))
  }, [socket])

  const handleToggleChatPin = useCallback(async (chatId: string, pinned: boolean) => {
    await surfaceCommandError(() => socket.command({ type: "chat.setPin", chatId, pinned }))
  }, [socket])

  const handleReorderProjectGroups = useCallback(async (projectIds: string[]) => {
    useKannaStateStore.getState().setOptimisticSidebarProjectOrder(projectIds)
    try {
      await withCommandFeedback(() => socket.command({ type: "sidebar.reorderProjectGroups", projectIds }))
    } catch {
      useKannaStateStore.getState().setOptimisticSidebarProjectOrder(null)
    }
  }, [socket])


  const stackCommands = useStackCommands(socket)

  const handleCreateStackChat = useCallback(async (
    primaryProjectId: string,
    stackId: string,
    stackBindings: Array<{ projectId: string; worktreePath: string; role: "primary" | "additional" }>,
  ) => {
    await surfaceCommandError(async () => {
      const chatPreferences = useChatPreferencesStore.getState()
      const sourceComposerState = activeChatId
        ? chatPreferences.getComposerState(activeChatId)
        : chatPreferences.getComposerState(NEW_CHAT_COMPOSER_ID)
      const result = await socket.command({
        type: "chat.create",
        projectId: primaryProjectId,
        stackId,
        stackBindings,
      })
      adoptNewChat(chatNavigator, { chatId: result.chatId, projectId: primaryProjectId, sourceState: sourceComposerState, project: sidebarProjectGroups.find((group) => group.groupKey === primaryProjectId) })
    })
  }, [activeChatId, chatNavigator, sidebarProjectGroups, socket])

  const handleListStackWorktrees = useCallback(async (projectId: string): Promise<GitWorktree[]> => {
    const result = await surfaceCommandError(() => socket.command({ type: "stack.listWorktrees", projectId }))
    return result?.worktrees ?? []
  }, [socket])


  const importClaudeSessions = useCallback(async () => {
    const result = await socket.command({ type: "sessions.importClaude" })
    return result
  }, [socket])

  const importClaudeSession = useCallback(async (sessionIds: string[]) => {
    return await socket.command({ type: "sessions.importClaudeSession", sessionIds })
  }, [socket])


  const openExternal = useCallback(async (command: {
    action: OpenExternalAction
    localPath: string
    line?: number
    column?: number
    editor?: EditorOpenSettings
  }) => {
    const appSettingsState = useAppSettingsStore.getState()
    clearCommandError()
    await socket.command({
      type: "system.openExternal",
      ...command,
      editor: command.action === "open_editor"
        ? command.editor ?? {
            preset: selectEditorPreset(appSettingsState),
            commandTemplate: selectEditorCommandTemplate(appSettingsState),
          }
        : undefined,
    })
  }, [socket])

  const handleOpenExternal = useCallback(async (action: OpenExternalAction, editor?: EditorOpenSettings) => {
    const localPath = runtime?.localPath ?? localProjects?.projects[0]?.localPath ?? sidebarProjectGroups[0]?.localPath
    if (!localPath) return
    await surfaceCommandError(() => openExternal({ action, localPath, editor }))
  }, [localProjects, openExternal, runtime?.localPath, sidebarProjectGroups])

  const handleCopyPath = useCallback(async (localPath: string) => {
    await surfaceCommandError(() => clipboard.writeText(localPath))
  }, [clipboard])

  const handleOpenLocalLink = useCallback(async (
    target: OpenLocalLinkTarget,
    action: OpenExternalAction = "open_editor",
    editor?: EditorOpenSettings,
  ) => {
    await surfaceCommandError(() => openExternal({
      action,
      localPath: target.path,
      line: target.line,
      column: target.column,
      editor,
    }))
  }, [openExternal])

  const handleOpenExternalPath = useCallback(async (action: "open_finder" | "open_editor", localPath: string) => {
    await surfaceCommandError(() => openExternal({ action, localPath }))
  }, [openExternal])


  const openSidebar = useCallback(() => useKannaStateStore.getState().setSidebarOpen(true), [])
  const closeSidebar = useCallback(() => useKannaStateStore.getState().setSidebarOpen(false), [])
  const collapseSidebar = useCallback(() => useKannaStateStore.getState().setSidebarCollapsed(true), [])
  const openAddProjectModal = useCallback(() => useKannaStateStore.getState().setAddProjectModalOpen(true), [])
  const closeAddProjectModal = useCallback(() => useKannaStateStore.getState().setAddProjectModalOpen(false), [])


  const handleCompose = useCallback(() => {
    const intent = resolveComposeIntent({
      selectedProjectId,
      sidebarProjectId: sidebarProjectGroups[0]?.groupKey,
      fallbackLocalProjectPath,
    })
    if (intent) {
      runPendingAction(COMPOSE_CHAT_KEY, () => startChatFromIntent(intent))
      return
    }

    chatNavigator.goHome()
  }, [chatNavigator, fallbackLocalProjectPath, selectedProjectId, sidebarProjectGroups, startChatFromIntent])


  const uiRestart = deriveUpdateRestartActivity(uiRestartPhase, updateSnapshot?.status)


  return useMemo(() => ({
      socket,
      routeChatId: activeChatId,
      sidebarData: resolvedSidebarData,
      localProjects,
      updateSnapshot,
      keybindings,
      pushConfig,
      llmProvider,
      connectionStatus,
      sidebarReady,
      uiRestartActive: uiRestart.active,
      uiRestartLabel: uiRestart.label,
      localProjectsReady,
      commandError,
      startingLocalPath,
      sidebarOpen,
      sidebarCollapsed,
      addProjectModalOpen,
      stacks: resolvedSidebarData.stacks,
      openSidebar,
      closeSidebar,
      collapseSidebar,
      openAddProjectModal,
      closeAddProjectModal,
      handleCreateChat,
      handleForkChat,
      handleOpenLocalProject,
      handleCreateProject,
      handleCheckForUpdates,
      handleInstallUpdate,
      handleForceReload,
      handleReadAppSettings,
      handleWriteAppSettings,
      handleTestMcpServer,
      handleMintBeaconPairingCode,
      handleUpdateBeacon,
      handleStartMcpOAuth,
      handleCompleteMcpOAuth,
      handleSetChatPolicyOverride,
      handleWriteCloudflareTunnel,
      handleWriteClaudeAuth,
      handleTestOAuthToken,
      handleReadLlmProvider,
      handleWriteLlmProvider,
      handleValidateLlmProvider,
      handleSignOut,
      handleRenameChat,
      handleArchiveChat,
      handleOpenArchivedChat,
      handleDeleteChat,
      handleArchiveBulkChats,
      handleDeleteBulkChats,
      handleHideProject,
      handleDeleteProject,
      handleToggleProjectStar,
      handleToggleChatPin,
      handleReorderProjectGroups,
      ...stackCommands,
      handleCreateStackChat,
      handleListStackWorktrees,
      importClaudeSessions,
      importClaudeSession,
      handleCopyPath,
      handleOpenExternal,
      handleOpenExternalPath,
      handleOpenLocalLink,
      handleCompose,
      chatNavigator,
  }), [activeChatId, addProjectModalOpen, chatNavigator, closeAddProjectModal, closeSidebar, collapseSidebar, commandError, connectionStatus, handleArchiveBulkChats, handleArchiveChat, handleCheckForUpdates, handleCompleteMcpOAuth, handleCompose, handleCopyPath, handleCreateChat, handleCreateProject, handleCreateStackChat, handleDeleteBulkChats, handleDeleteChat, handleDeleteProject, handleForceReload, handleForkChat, handleHideProject, handleInstallUpdate, handleListStackWorktrees, handleMintBeaconPairingCode, handleOpenArchivedChat, handleOpenExternal, handleOpenExternalPath, handleOpenLocalLink, handleOpenLocalProject, handleReadAppSettings, handleReadLlmProvider, handleRenameChat, handleReorderProjectGroups, handleSetChatPolicyOverride, handleSignOut, handleStartMcpOAuth, handleTestMcpServer, handleTestOAuthToken, handleToggleChatPin, handleToggleProjectStar, handleUpdateBeacon, handleValidateLlmProvider, handleWriteAppSettings, handleWriteClaudeAuth, handleWriteCloudflareTunnel, handleWriteLlmProvider, importClaudeSession, importClaudeSessions, keybindings, llmProvider, localProjects, localProjectsReady, openAddProjectModal, openSidebar, pushConfig, resolvedSidebarData, sidebarCollapsed, sidebarOpen, sidebarReady, socket, stackCommands, startingLocalPath, uiRestart.active, uiRestart.label, updateSnapshot])
}

