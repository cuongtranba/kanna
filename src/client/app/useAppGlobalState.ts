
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
  type AppSettingsSnapshot, type KeybindingsSnapshot, type PushConfigSnapshot, type UpdateInstallResult, type UpdateSnapshot } from "#shared/types.ts"
import type { AgentProvider, ChatDiffSnapshot, ChatSnapshot, LocalProjectsSnapshot, ProjectCommandsSnapshot, SidebarData } from "#shared/types.ts"
import { allProjectGroups } from "#shared/sidebar-data.ts"
import { NEW_CHAT_COMPOSER_ID, useChatPreferencesStore } from "#client/stores/chatPreferencesStore.ts"
import { useNewSessionStore } from "#client/stores/newSessionStore.ts"
import { flyChatTitleToTab } from "#client/lib/motion/titleFlip.adapter.ts"
import { selectEditorCommandTemplate, selectEditorPreset, useAppSettingsStore } from "#client/stores/appSettingsStore.ts"
import { useAppDialog } from "#client/components/ui/app-dialog.tsx"
import type { ClientCommand, EditorOpenSettings, OpenExternalAction } from "#shared/protocol.ts"
import type { FollowedSessionsSnapshot } from "#shared/protocol.ts"
import type { CronJobsGlobalSnapshot } from "#shared/cron/types.ts"
import type { InboxSnapshot } from "#shared/inbox/types.ts"
import type { WebhooksSnapshot } from "#shared/webhooks/types.ts"
import type { McpSourcesSnapshot } from "#shared/mcp-sources/types.ts"
import type { BeaconsSnapshot } from "#shared/beacon-status.ts"
import type { PackageUpdateSnapshot } from "#shared/packages/types.ts"
import { useFollowedSessionsStore } from "#client/stores/followedSessionsStore.ts"
import { useCronJobsStore } from "#client/stores/cronJobsStore.ts"
import { useInboxStore } from "#client/stores/inboxStore.ts"
import { useWebhooksStore } from "#client/stores/webhooksStore.ts"
import { useMcpSourcesStore } from "#client/stores/mcpSourcesStore.ts"
import { useBeaconsStore } from "#client/stores/beaconsStore.ts"
import { usePackageInventoryStore } from "#client/stores/packageInventoryStore.ts"
import { useOpenRouterModelsStore } from "#client/stores/openrouterModelsStore.ts"
import { useCodexModelsStore } from "#client/stores/codexModelsStore.ts"
import { gitSnapshotKey, useKannaStateStore } from "#client/stores/kannaStateStore.ts"
import { usePaneLayoutStore } from "#client/stores/paneLayoutStore.ts"
import { collectPanes } from "#client/lib/paneTree/index.ts"
import { useSlashCommandsStore } from "#client/stores/slashCommandsStore.ts"
import { onRejected } from "#shared/errors.ts"
import { clearCommandError, reportCommandFailure, surfaceCommandError, withCommandFeedback } from "#client/lib/commandFeedback.ts"
import type { ProjectRequest } from "#client/lib/projectRequest.ts"
import { adoptNewChat } from "#client/app/chatLifecycle.ts"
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
import { deriveUpdateRestartActivity, sameDiffs, shouldPreserveExistingProjectDiffs, UpdateRestartRuntime } from "#client/app/appRuntime.ts"
import type { OpenLocalLinkTarget } from "#client/components/messages/shared.tsx"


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

export function applyProjectCommandsSnapshot(
  subscribedProjectId: string,
  snapshot: ProjectCommandsSnapshot | null,
): void {
  if (!snapshot || snapshot.projectId !== subscribedProjectId) return
  useSlashCommandsStore.getState().setForProject(snapshot.projectId, snapshot.commands)
}

async function readAppSettings(socket: KannaSocket): Promise<void> {
  useAppSettingsStore.getState().setHydrationStatus("loading")
  const snapshot = await surfaceCommandError(() => socket.command({ type: "settings.readAppSettings" }))
  if (snapshot) {
    applyAppSettingsSnapshot(snapshot)
  } else {
    useAppSettingsStore.getState().setHydrationStatus("error")
  }
}

export type AppSettingsWriteCommand = Extract<ClientCommand, { type: "appSettings.setCloudflareTunnel" | "appSettings.setClaudeAuth" }>

async function writeAppSettings(socket: KannaSocket, patch: AppSettingsPatch, command?: AppSettingsWriteCommand): Promise<void> {
  try {
    useAppSettingsStore.getState().applyOptimisticPatch(patch)
    applyAppSettingsSnapshot(await withCommandFeedback(() => socket.command(command ?? { type: "settings.writeAppSettingsPatch", patch })))
  } catch (error) {
    await readAppSettings(socket)
    throw error
  }
}

export async function readLlmProvider(socket: KannaSocket): Promise<void> {
  const snapshot = await surfaceCommandError(() => socket.command({ type: "settings.readLlmProvider" }))
  if (snapshot) useKannaStateStore.getState().setLlmProvider(snapshot)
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

function subscribeAppTopics(socket: KannaSocket): () => void {
  const unsubscribes = [
    socket.subscribe<SidebarData>({ type: "sidebar" }, (snapshot) => {
      const store = useKannaStateStore.getState()
      store.setSidebarData(snapshot)
      store.setOptimisticSidebarProjectOrder((current) => (
        current && applySidebarProjectOrder(snapshot.projectGroups, current) === snapshot.projectGroups
          ? null
          : current
      ))
      store.setSidebarReady(true)
      clearCommandError()
    }),
    socket.subscribe<LocalProjectsSnapshot>({ type: "local-projects" }, (snapshot) => {
      const store = useKannaStateStore.getState()
      store.setLocalProjects(snapshot)
      store.setLocalProjectsReady(true)
      clearCommandError()
    }),
    socket.subscribe<UpdateSnapshot>({ type: "update" }, (snapshot) => {
      useKannaStateStore.getState().setUpdateSnapshot(snapshot)
      clearCommandError()
    }),
    socket.subscribe<KeybindingsSnapshot>({ type: "keybindings" }, (snapshot) => {
      useKannaStateStore.getState().setKeybindings(snapshot)
      clearCommandError()
    }),
    socket.subscribe<AppSettingsSnapshot>({ type: "app-settings" }, applyAppSettingsSnapshot),
    socket.subscribe<PushConfigSnapshot>({ type: "push-config" }, (snapshot) => { useKannaStateStore.getState().setPushConfig(snapshot) }),
    socket.subscribe<FollowedSessionsSnapshot>({ type: "followed-sessions" }, (snapshot) => { useFollowedSessionsStore.getState().setFollowed(snapshot.chatIds) }),
    socket.subscribe<CronJobsGlobalSnapshot>({ type: "cron-jobs" }, (snapshot) => { useCronJobsStore.getState().setRows(snapshot.rows) }),
    socket.subscribe<WebhooksSnapshot>({ type: "webhooks" }, (snapshot) => { useWebhooksStore.getState().setHooks(snapshot.hooks) }),
    socket.subscribe<InboxSnapshot>({ type: "inbox" }, (snapshot) => { useInboxStore.getState().applySnapshot(snapshot) }),
    socket.subscribe<McpSourcesSnapshot>({ type: "mcp-sources" }, (snapshot) => { useMcpSourcesStore.getState().setStatuses(snapshot.sources) }),
    socket.subscribe<BeaconsSnapshot>({ type: "beacons" }, (snapshot) => { useBeaconsStore.getState().setRows(snapshot.beacons) }),
    socket.subscribe<PackageUpdateSnapshot>({ type: "package-updates" }, (snapshot) => { usePackageInventoryStore.getState().setUpdateSnapshot(snapshot) }),
  ]
  return () => { for (const unsubscribe of unsubscribes) unsubscribe() }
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

async function resolveStartChatProjectId(socket: KannaSocket, intent: StartChatIntent): Promise<string> {
  if (intent.kind === "project_id") return intent.projectId
  if (intent.kind === "local_path") return (await socket.command({ type: "project.open", localPath: intent.localPath })).projectId
  const result = await socket.command(
    intent.project.mode === "new"
      ? { type: "project.create", localPath: intent.project.localPath, title: intent.project.title }
      : { type: "project.open", localPath: intent.project.localPath }
  )
  return result.projectId
}

async function openExternal(socket: KannaSocket, command: Omit<Extract<ClientCommand, { type: "system.openExternal" }>, "type">): Promise<void> {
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
}

export interface AppGlobalState {
  socket: KannaSocket
  routeChatId: string | null
  sidebarData: SidebarData
  localProjects: LocalProjectsSnapshot | null
  updateSnapshot: UpdateSnapshot | null
  keybindings: KeybindingsSnapshot | null
  pushConfig: PushConfigSnapshot | null
  connectionStatus: SocketStatus
  sidebarReady: boolean
  uiRestartActive: boolean
  uiRestartLabel: string
  localProjectsReady: boolean
  commandError: string | null
  startingLocalPath: string | null
  handleCreateChat: (projectId: string) => Promise<void>
  handleOpenLocalProject: (localPath: string) => Promise<void>
  handleCreateProject: (project: ProjectRequest) => Promise<void>
  handleInstallUpdate: (version?: string) => Promise<void>
  handleForceReload: () => Promise<void>
  handleWriteAppSettings: (patch: AppSettingsPatch, command?: AppSettingsWriteCommand) => Promise<void>
  handleSignOut: () => Promise<void>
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
  const connectionStatus = useKannaStateStore((state) => state.connectionStatus)
  const sidebarReady = useKannaStateStore((state) => state.sidebarReady)
  const localProjectsReady = useKannaStateStore((state) => state.localProjectsReady)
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

  useEffect(() => subscribeAppTopics(socket), [socket])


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
          (snapshot) => { applyProjectCommandsSnapshot(projectId, snapshot) },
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


  useEffect(() => {
    if (connectionStatus !== "connected") return
    runDetached("read app settings", readAppSettings(socket))
  }, [connectionStatus, socket])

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

  const handleWriteAppSettings = useCallback(
    (patch: AppSettingsPatch, command?: AppSettingsWriteCommand) => writeAppSettings(socket, patch, command),
    [socket],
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
    runPendingAction(LLM_PROVIDER_READ_KEY, () => readLlmProvider(socket))
  }, [connectionStatus, socket])


  useEffect(() => {
    if (selectedProjectId) return
    const firstGroup = sidebarProjectGroups[0]
    if (firstGroup) {
      useKannaStateStore.getState().setSelectedProjectId(firstGroup.groupKey)
    }
  }, [selectedProjectId, sidebarProjectGroups])


  const handleSignOut = useCallback(async () => {
    await surfaceCommandError(async () => {
      await postAuthLogout()
      dom.reload()
    })
  }, [dom])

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
      await createChatForProject(await resolveStartChatProjectId(socket, intent))
    })
    useKannaStateStore.getState().setStartingLocalPath(null)
  }, [createChatForProject, socket])

  const handleCreateChat = useCallback(async (projectId: string) => {
    await startChatFromIntent({ kind: "project_id", projectId })
  }, [startChatFromIntent])

  const handleOpenLocalProject = useCallback(async (localPath: string) => {
    await startChatFromIntent({ kind: "local_path", localPath })
  }, [startChatFromIntent])

  const handleCreateProject = useCallback(async (project: ProjectRequest) => {
    await startChatFromIntent({ kind: "project_request", project })
  }, [startChatFromIntent])

  const handleOpenExternal = useCallback(async (action: OpenExternalAction, editor?: EditorOpenSettings) => {
    const localPath = runtime?.localPath ?? localProjects?.projects[0]?.localPath ?? sidebarProjectGroups[0]?.localPath
    if (!localPath) return
    await surfaceCommandError(() => openExternal(socket, { action, localPath, editor }))
  }, [localProjects, runtime?.localPath, sidebarProjectGroups, socket])

  const handleCopyPath = useCallback(async (localPath: string) => {
    await surfaceCommandError(() => clipboard.writeText(localPath))
  }, [clipboard])

  const handleOpenLocalLink = useCallback(async (
    target: OpenLocalLinkTarget,
    action: OpenExternalAction = "open_editor",
    editor?: EditorOpenSettings,
  ) => {
    await surfaceCommandError(() => openExternal(socket, { action, localPath: target.path, line: target.line, column: target.column, editor }))
  }, [socket])

  const handleOpenExternalPath = useCallback(async (action: "open_finder" | "open_editor", localPath: string) => {
    await surfaceCommandError(() => openExternal(socket, { action, localPath }))
  }, [socket])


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
      connectionStatus,
      sidebarReady,
      uiRestartActive: uiRestart.active,
      uiRestartLabel: uiRestart.label,
      localProjectsReady,
      commandError,
      startingLocalPath,
      handleCreateChat,
      handleOpenLocalProject,
      handleCreateProject,
      handleInstallUpdate,
      handleForceReload,
      handleWriteAppSettings,
      handleSignOut,
      handleCopyPath,
      handleOpenExternal,
      handleOpenExternalPath,
      handleOpenLocalLink,
      handleCompose,
      chatNavigator,
  }), [activeChatId, chatNavigator, commandError, connectionStatus, handleCompose, handleCopyPath, handleCreateChat, handleCreateProject, handleForceReload, handleInstallUpdate, handleOpenExternal, handleOpenExternalPath, handleOpenLocalLink, handleOpenLocalProject, handleSignOut, handleWriteAppSettings, keybindings, localProjects, localProjectsReady, pushConfig, resolvedSidebarData, sidebarReady, socket, startingLocalPath, uiRestart.active, uiRestart.label, updateSnapshot])
}
