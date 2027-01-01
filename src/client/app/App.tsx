import { lazy, Suspense, useCallback, useEffect, useLayoutEffect, useMemo, useRef, type ReactNode } from "react"
import { QueryClientProvider } from "@tanstack/react-query"
import { MotionConfig } from "motion/react"
import { Navigate, Outlet, Route, Routes, useLocation, useNavigate, useParams } from "react-router-dom"
import { queryClient } from "#client/query/queryClient.ts"
import { Flower } from "lucide-react"
import { ChatPolicyDialog } from "#client/components/chat-ui/ChatPolicyDialog.tsx"
import { useKannaStateStore } from "#client/stores/kannaStateStore.ts"
import { withCommandFeedback } from "#client/lib/commandFeedback.ts"
import { POLICY_DEFAULT, type ChatPermissionPolicyOverride } from "#shared/permission-policy.ts"
import { AppDialogProvider } from "#client/components/ui/app-dialog.tsx"
import { Button } from "#client/components/ui/button.tsx"
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "#client/components/ui/card.tsx"
import { Input } from "#client/components/ui/input.tsx"
import { TooltipProvider } from "#client/components/ui/tooltip.tsx"
import { Toaster } from "#client/components/ui/toaster.tsx"
import { errorMessage } from "#shared/errors.ts"
import { APP_NAME, APP_VERSION } from "#shared/branding.ts"
import type { ChatSoundPreference } from "#client/stores/chatSoundPreferencesStore.ts"
import { selectChatSoundId, selectChatSoundPreference, useAppSettingsStore } from "#client/stores/appSettingsStore.ts"
import { usePluginContributions } from "#client/plugins/usePluginContributions.ts"
import { playChatNotificationSound, shouldPlayChatSound } from "#client/lib/chatSounds.ts"
import { useAppNotices } from "#client/app/useAppNotices.ts"
import { useNoticeToasts } from "#client/app/useNoticeToasts.ts"
import { usePushPresence } from "#client/app/usePushPresence.ts"
import { useWaitingChatTabs } from "#client/app/useWaitingChatTabs.ts"
import { getChatSoundBurstCount, getNotificationTitle } from "#client/app/chatNotifications.ts"
import { cn } from "#client/lib/utils.ts"
import { SHELL_CONTENT_CARD_CLASS, SHELL_CONTENT_CARD_RAIL_HIDDEN_CLASS } from "#client/lib/shellChrome.ts"
import { selectIsAnySpawning, useNewSessionStore } from "#client/stores/newSessionStore.ts"
import { followChatInputStorage } from "#client/stores/chatInputStore.ts"
import { KannaSidebar } from "#client/app/KannaSidebar.tsx"
import { useSidebarActions } from "#client/app/useSidebarActions.ts"
import { QuickSwitcher } from "#client/components/quick-switcher/QuickSwitcher.tsx"
import { displayedProject, navigationKeyCommands, workspaceCommands } from "#client/app/workspaceCommands.ts"
import { useWorkspacePages } from "#client/app/useWorkspacePages.ts"
import { useKeyCommands } from "#client/hooks/useKeyCommands.ts"
import { useQuickSwitcherHotkey } from "#client/hooks/useQuickSwitcherHotkey.ts"
import { AppBootstrap } from "#client/app/AppBootstrap.tsx"
import { SharePage } from "#client/app/share-view/SharePage.tsx"
import { useKannaState } from "#client/app/useKannaState.ts"
import { KannaSocketProvider } from "#client/app/KannaSocketProvider.tsx"
import { AppGlobalProvider } from "#client/app/AppGlobalProvider.tsx"
import { useSidebarSwipeGesture } from "#client/app/sidebarSwipeGesture.ts"
import { createDrawerVisual, usePresentDrawerOnToggle } from "#client/app/drawerVisual.ts"
import { selectInboxUnreadCount, selectSnapshotAt, useInboxStore } from "#client/stores/inboxStore.ts"
import { noticeToasts, toastFailure } from "#client/stores/noticeToastStore.ts"
import { useViewportStore, useViewportSubscription } from "#client/stores/viewportStore.ts"
import { isDrawerViewport } from "#client/lib/viewport.ts"
import type { AppSettingsSnapshot, LocalProjectSummary } from "#shared/types.ts"
import { log } from "#shared/log.ts"
import { useAppShellStore } from "#client/stores/appShellStore.ts"
import { PasswordScreenStore } from "#client/app/PasswordScreen.store.ts"
import type { DomPort } from "#client/ports/domPort.ts"
import type { TimerPort } from "#client/ports/timerPort.ts"
import type { StoragePort } from "#client/ports/storagePort.ts"
import { domAdapter } from "#client/adapters/dom.adapter.ts"
import { timerAdapter } from "#client/adapters/timer.adapter.ts"
import { localStorageAdapter } from "#client/adapters/storage.adapter.ts"
import { fetchAuthStatus, postAuthLogin, type AuthLoginOutcome, type AuthStatusResponse } from "#client/api/auth.ts"
import { runDetached } from "#client/lib/runDetached.ts"
import { pendingActionKey, runPendingAction, usePendingAction } from "#client/stores/pendingActionsStore.ts"
import { createChatKey, openProjectKey } from "#client/components/chat-ui/sidebar/sidebarPendingActions.ts"
import { chatPath, CHAT_ROUTE_PATTERN, PLUGIN_PAGE_ROUTE_PATTERN } from "#client/lib/paneTree/index.ts"
import { withScopedStoreInit } from "#client/lib/createScopedStore.tsx"

const drawerVisual = createDrawerVisual()
const openSidebar = () => useKannaStateStore.getState().setSidebarOpen(true)
const closeSidebar = () => useKannaStateStore.getState().setSidebarOpen(false)
const collapseSidebar = () => useKannaStateStore.getState().setSidebarCollapsed(true)

const EMPTY_LOCAL_PROJECTS: LocalProjectSummary[] = []
const VERSION_SEEN_STORAGE_KEY = "kanna:last-seen-version"
const AUTH_STATUS_RETRY_DELAY_MS = 500
const AUTH_LOGIN_KEY = pendingActionKey("auth.login")
const WORKSPACE_PATHS = [
  "/",
  "/projects",
  "/projects/:projectId",
  "/projects/:projectId/:section",
  "/automations",
  "/settings/:sectionId",
  CHAT_ROUTE_PATTERN,
  "/workflows/:chatId",
  "/cron",
  "/webhooks",
  "/inbox",
  "/inbox/:threadId",
  "/boards/:projectId",
  "/boards/:projectId/:boardId",
  PLUGIN_PAGE_ROUTE_PATTERN,
] as const
const WorkspacePage = lazy(() => import("#client/app/ChatPage/index.tsx").then((module) => ({ default: module.WorkspacePage })))
const NotFoundPage = lazy(() => import("#client/app/MissingPage.tsx").then((module) => ({ default: module.NotFoundPage })))

function DeferredRoute({ children }: { children: ReactNode }) {
  return <Suspense fallback={<AppBootstrap label="Opening workspace" />}>{children}</Suspense>
}

export interface AppPorts {
  dom?: DomPort
  timer?: TimerPort
  storage?: StoragePort
}

type AppAuthState =
  | { status: "checking" }
  | { status: "ready" }
  | { status: "locked"; error: string | null }

export function getAppAuthStateFromStatus(payload: Partial<AuthStatusResponse>): AppAuthState {
  if (!payload.enabled || payload.authenticated) {
    return { status: "ready" }
  }

  return { status: "locked", error: null }
}

function PasswordScreenInner({
  error,
  onSubmit,
}: {
  error: string | null
  onSubmit: (password: string) => Promise<void>
}) {
  const password = PasswordScreenStore.useScopedStore((s) => s.password)
  const submitting = PasswordScreenStore.useScopedStore((s) => s.submitting)
  const setPassword = PasswordScreenStore.useScopedStore((s) => s.setPassword)
  const setSubmitting = PasswordScreenStore.useScopedStore((s) => s.setSubmitting)

  async function submit() {
    setSubmitting(true)
    try {
      await onSubmit(password)
      setPassword("")
    } finally {
      setSubmitting(false)
    }
  }

  function handleSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (!password || submitting) return
    runPendingAction(AUTH_LOGIN_KEY, submit)
  }

  return (
    <div className="flex min-h-[100dvh] items-center justify-center bg-background px-6 py-10">
      <Card className="w-full max-w-md rounded-3xl border border-border bg-card shadow-sm">
        <CardHeader className="flex flex-col p-2 space-y-3 px-6 pt-6 pb-5 pl-[28px]">
          <div className="flex items-center gap-3">
            <Flower className="h-5 w-5 text-logo" />
            <div>
              <CardTitle className="font-logo text-xl text-foreground">{APP_NAME}</CardTitle>
            </div>
          </div>
          <CardDescription className="leading-6">
            Enter your password to continue.
          </CardDescription>
        </CardHeader>
        <CardContent className="px-6 pb-6">
          <form className="space-y-4" onSubmit={handleSubmit}>
            {error ? (
              <div className="rounded-2xl border border-destructive/20 bg-destructive/10 px-4 py-3 text-sm text-foreground">
                {error}
              </div>
            ) : null}
            <Input
              id="kanna-password"
              type="password"
              autoComplete="current-password"
              value={password}
              onChange={(event) => setPassword(event.target.value)}
              placeholder="Password"
              disabled={submitting}
              className="h-11 rounded-2xl bg-background"
            />
            <Button
              type="submit"
              disabled={password.length === 0}
              pending={submitting}
              className="h-11 w-full"
            >
              {submitting ? "Unlocking..." : "Unlock"}
            </Button>
          </form>
        </CardContent>
      </Card>
    </div>
  )
}

const PasswordScreen = withScopedStoreInit(PasswordScreenStore, PasswordScreenInner, () => ({}))

const LOGIN_FAILURE_MESSAGE: Record<Exclude<AuthLoginOutcome, "ok">, string> = {
  rejected: "Incorrect password. Try again.",
  throttled: "Too many attempts. Wait a minute, then try again.",
}

function useAppAuthState(ports: AppPorts = {}) {
  const timer = ports.timer ?? timerAdapter
  const dom = ports.dom ?? domAdapter
  const authStatus = useAppShellStore((s) => s.authStatus)
  const retryTimeoutRef = useRef<number | null>(null)
  const refreshRef = useRef<() => Promise<void>>(async () => { })

  const refresh = useCallback(async () => {
    if (retryTimeoutRef.current !== null) {
      timer.clearTimeout(retryTimeoutRef.current)
      retryTimeoutRef.current = null
    }

    const { authStatus: current, setAuthStatus } = useAppShellStore.getState()
    setAuthStatus(current.status === "ready" ? current : { status: "checking" })

    const result = await fetchAuthStatus()
    if (result.kind === "retry") {
      retryTimeoutRef.current = timer.setTimeout(() => {
        runDetached("auth status retry", refreshRef.current())
      }, AUTH_STATUS_RETRY_DELAY_MS)
      return
    }

    useAppShellStore.getState().setAuthStatus(getAppAuthStateFromStatus(result.status))
  }, [timer])

  useLayoutEffect(() => {
    refreshRef.current = refresh
  })

  useEffect(() => {
    runDetached("auth status", refresh())
    return () => {
      if (retryTimeoutRef.current !== null) {
        timer.clearTimeout(retryTimeoutRef.current)
      }
    }
  }, [refresh, timer])

  const submitPassword = useCallback(async (password: string) => {
    const next = dom.getPathname() + dom.getSearch()
    let outcome: AuthLoginOutcome
    try {
      outcome = await postAuthLogin({ password, next })
    } catch {
      useAppShellStore.getState().setAuthStatus({ status: "locked", error: "Could not reach the server. Try again." })
      return
    }

    if (outcome !== "ok") {
      useAppShellStore.getState().setAuthStatus({ status: "locked", error: LOGIN_FAILURE_MESSAGE[outcome] })
      return
    }

    await refresh()
  }, [dom, refresh])

  return {
    state: authStatus,
    submitPassword,
  }
}

export function shouldRedirectToChangelog(pathname: string, currentVersion: string, seenVersion: string | null) {
  return pathname === "/" && Boolean(currentVersion) && seenVersion !== null && seenVersion !== currentVersion
}

export function shouldPlayChatNotificationSound(
  appSettings: AppSettingsSnapshot | null,
  preference: ChatSoundPreference,
  dom: DomPort = domAdapter,
) {
  return Boolean(appSettings) && shouldPlayChatSound(preference, dom)
}

function KannaLayoutInner({ ports = {} }: { ports?: AppPorts } = {}) {
  const dom = ports.dom ?? domAdapter
  const storage = ports.storage ?? localStorageAdapter
  const location = useLocation()
  const navigate = useNavigate()
  const params = useParams()
  const state = useKannaState(params.chatId ?? null)
  usePluginContributions()
  const chatSoundPreference = useAppSettingsStore(selectChatSoundPreference)
  const chatSoundId = useAppSettingsStore(selectChatSoundId)
  const appSettings = useAppSettingsStore((s) => s.settings)
  const currentVersion = APP_VERSION
  const viewportWidth = useViewportStore((viewport) => viewport.width)
  const drawerViewport = isDrawerViewport(viewportWidth)
  const sidebarOpen = useKannaStateStore((store) => store.sidebarOpen)
  const sidebarCollapsed = useKannaStateStore((store) => store.sidebarCollapsed)
  const mobileSidebarModalOpen = sidebarOpen && drawerViewport
  const isSpawningChat = useNewSessionStore(selectIsAnySpawning)
  useViewportSubscription()
  useSidebarSwipeGesture({
    sidebarOpen,
    onOpen: openSidebar,
    onClose: closeSidebar,
    visual: drawerVisual,
  })
  usePresentDrawerOnToggle(sidebarOpen, drawerViewport, drawerVisual)
  const previousSidebarDataRef = useRef<ReturnType<typeof useKannaState>["sidebarData"] | null>(null)
  const { handleCreateChat, socket } = state
  const handleImportClaudeSessions = useCallback(async () => {
    try {
      const result = await socket.command({ type: "sessions.importClaude" })
      const parts = [
        `Imported ${result.imported}`,
        `updated ${result.updated}`,
        `skipped ${result.skipped}`,
        `failed ${result.failed}`,
      ]
      const suffix = result.newProjects > 0 ? ` (${result.newProjects} new projects)` : ""
      noticeToasts.show({ tone: "muted", title: "Import complete", description: `${parts.join(", ")}.${suffix}` })
    } catch (error) {
      log.error("[kanna/import] failed", String(error))
      toastFailure("Import failed", errorMessage(error))
    }
  }, [socket])

  const handleImportClaudeSessionIds = useCallback(async (sessionIds: string[]) => {
    try {
      const result = await socket.command({ type: "sessions.importClaudeSession", sessionIds })
      const firstChat = result.results.find((r) => r.chatId)
      const failures = result.results.filter((r) => r.status === "failed")
      if (failures.length > 0) {
        toastFailure(firstChat ? "Imported with errors" : "Import failed", failures.map((f) => `${f.sessionId}: ${f.error}`).join("\n"))
      }
      if (firstChat?.chatId) navigate(chatPath(firstChat.chatId))
    } catch (error) {
      log.error("[kanna/import] failed", String(error))
      toastFailure("Import failed", errorMessage(error))
    }
  }, [navigate, socket])

  const permissionsChatId = useAppShellStore((s) => s.permissionsChatId)
  const setPermissionsChatId = useAppShellStore((s) => s.setPermissionsChatId)
  const handleSidebarEditPermissions = useCallback((chatId: string) => {
    setPermissionsChatId(chatId)
    if (state.activeChatId !== chatId) {
      navigate(chatPath(chatId))
    }
  }, [navigate, setPermissionsChatId, state.activeChatId])
  const policyApplyKey = pendingActionKey("chat.setPolicyOverride", permissionsChatId ?? "")
  const policyApplying = usePendingAction(policyApplyKey)
  const handleApplyChatPolicy = useCallback((policyOverride: ChatPermissionPolicyOverride | null) => {
    if (!permissionsChatId) return
    runPendingAction(policyApplyKey, async () => {
      await withCommandFeedback(() => socket.command({ type: "chat.setPolicyOverride", chatId: permissionsChatId, policyOverride }))
      setPermissionsChatId(null)
    })
  }, [permissionsChatId, policyApplyKey, setPermissionsChatId, socket])

  const permissionsChatTitle = state.chatSnapshot?.runtime.title ?? "Session"
  const permissionsCurrentOverride = state.chatSnapshot?.runtime.policyOverride ?? null

  useQuickSwitcherHotkey(state.keybindings, dom)
  const handleQuickSwitcherOpenChat = useCallback((chatId: string) => {
    navigate(chatPath(chatId))
  }, [navigate])
  const handleQuickSwitcherCreateChat = useCallback((projectId: string) => {
    runPendingAction(createChatKey(projectId), () => handleCreateChat(projectId))
  }, [handleCreateChat])
  const quickSwitcherOpenProjectPath = state.handleOpenLocalProject
  const handleQuickSwitcherOpenProjectPath = useCallback((localPath: string) => {
    runPendingAction(openProjectKey(localPath), () => quickSwitcherOpenProjectPath(localPath))
  }, [quickSwitcherOpenProjectPath])
  const quickSwitcherLocalProjects = state.localProjects?.projects ?? EMPTY_LOCAL_PROJECTS
  const shownProject = useMemo(() => displayedProject(location.pathname, state.sidebarData), [location.pathname, state.sidebarData])
  const shownProjectId = shownProject?.projectId ?? null
  const workspacePages = useWorkspacePages()
  const quickSwitcherCommands = useMemo(() => workspaceCommands(shownProject, workspacePages), [shownProject, workspacePages])
  const handleQuickSwitcherNavigate = useCallback((path: string) => {
    navigate(path)
  }, [navigate])
  const navigationKeys = useMemo(() => navigationKeyCommands(quickSwitcherCommands, navigate), [navigate, quickSwitcherCommands])
  useKeyCommands(navigationKeys, state.keybindings, dom)

  const sidebarActions = useSidebarActions(state)
  const { onOpenArchivedChat } = sidebarActions
  const handleQuickSwitcherOpenArchivedChat = useCallback((chatId: string) => {
    runDetached("open archived chat", onOpenArchivedChat(chatId))
  }, [onOpenArchivedChat])
  const sidebarElement = useMemo(() => (
    <KannaSidebar
      data={state.sidebarData}
      activeChatId={state.activeChatId}
      connectionStatus={state.connectionStatus}
      open={sidebarOpen}
      collapsed={sidebarCollapsed}
      onClose={closeSidebar}
      onCollapse={collapseSidebar}
      currentProjectId={shownProjectId}
      keybindings={state.keybindings}
      actions={sidebarActions}
      onEditChatPermissions={handleSidebarEditPermissions}
      onImportClaudeSessions={handleImportClaudeSessions}
      onImportClaudeSessionIds={handleImportClaudeSessionIds}
      editorLabel={state.editorLabel}
      updateSnapshot={state.updateSnapshot}
    />
  ), [
    handleImportClaudeSessions,
    handleImportClaudeSessionIds,
    handleSidebarEditPermissions,
    sidebarActions,
    shownProjectId,
    state.activeChatId,
    state.connectionStatus,
    state.editorLabel,
    state.keybindings,
    sidebarCollapsed,
    state.sidebarData,
    sidebarOpen,
    state.updateSnapshot,
  ])

  useEffect(() => {
    const seenVersion = storage.getItem(VERSION_SEEN_STORAGE_KEY)
    const shouldRedirect = shouldRedirectToChangelog(location.pathname, currentVersion, seenVersion)
    storage.setItem(VERSION_SEEN_STORAGE_KEY, currentVersion)
    if (!shouldRedirect) return
    navigate("/settings/changelog", { replace: true })
  }, [currentVersion, location.pathname, navigate, storage])

  useLayoutEffect(() => {
    dom.setTitle(APP_NAME)
  }, [dom, location.key])

  const inboxUnread = useInboxStore(selectInboxUnreadCount)
  const notificationTitle = getNotificationTitle(state.sidebarData, inboxUnread)
  const notificationTitleRef = useRef(notificationTitle)

  useEffect(() => {
    notificationTitleRef.current = notificationTitle
  }, [notificationTitle])

  useEffect(() => {
    function handlePageShow() {
      dom.setTitle(notificationTitleRef.current)
    }

    function handlePageHide() {
      dom.setTitle(APP_NAME)
    }

    const removePageShow = dom.addWindowListener("pageshow", handlePageShow)
    const removePageHide = dom.addWindowListener("pagehide", handlePageHide)
    return () => {
      removePageShow()
      removePageHide()
    }
  }, [dom])

  useEffect(() => {
    dom.setTitle(notificationTitle)
  }, [dom, location.key, notificationTitle])

  useEffect(() => followChatInputStorage(dom), [dom])

  useWaitingChatTabs(state.sidebarData, state.sidebarReady)
  const notices = useAppNotices()
  const inboxReady = useInboxStore(selectSnapshotAt) !== 0
  const pushPreferences = state.pushConfig?.preferences ?? null
  usePushPresence(state.socket, location.pathname)
  useNoticeToasts(notices, state.sidebarReady && inboxReady, pushPreferences)

  useEffect(() => {
    const burstCount = getChatSoundBurstCount(previousSidebarDataRef.current, state.sidebarData, pushPreferences)
    previousSidebarDataRef.current = state.sidebarData

    if (burstCount <= 0) return
    if (!shouldPlayChatNotificationSound(appSettings, chatSoundPreference)) return

    runDetached("chat notification sound", playChatNotificationSound(chatSoundId, burstCount))
  }, [appSettings, chatSoundId, chatSoundPreference, pushPreferences, state.sidebarData])

  if (state.uiRestartActive) {
    return <AppBootstrap label={state.uiRestartLabel} />
  }

  if (!state.sidebarReady) {
    return <AppBootstrap label="Connecting to workspace" />
  }

  return (
    <div className="kanna-behind-modal flex h-[100dvh] min-h-[100dvh] flex-col overflow-hidden bg-shell">
      <div
        className="flex flex-1 min-h-0 overflow-hidden"
        data-kanna-spawning={isSpawningChat ? "true" : undefined}
      >
        {sidebarElement}
        <div
          className={cn(
            "flex flex-1 flex-col overflow-hidden",
            SHELL_CONTENT_CARD_CLASS,
            sidebarCollapsed && SHELL_CONTENT_CARD_RAIL_HIDDEN_CLASS,
            isSpawningChat && "kanna-surface-forward",
          )}
          inert={mobileSidebarModalOpen ? true : undefined}
          aria-hidden={mobileSidebarModalOpen ? "true" : undefined}
        >
          <Outlet context={state} />
        </div>
      </div>
      <QuickSwitcher
        homeDir={state.localProjects?.machine.homeDir ?? ""}
        localProjects={quickSwitcherLocalProjects}
        commands={quickSwitcherCommands}
        keybindings={state.keybindings}
        onNavigate={handleQuickSwitcherNavigate}
        onOpenArchivedChat={handleQuickSwitcherOpenArchivedChat}
        onOpenChat={handleQuickSwitcherOpenChat}
        onCreateChat={handleQuickSwitcherCreateChat}
        onOpenProjectPath={handleQuickSwitcherOpenProjectPath}
        ports={ports}
      />
      <ChatPolicyDialog
        open={permissionsChatId != null && permissionsChatId === state.activeChatId}
        chatTitle={permissionsChatTitle}
        baseline={POLICY_DEFAULT}
        current={permissionsCurrentOverride}
        onCancel={() => setPermissionsChatId(null)}
        onApply={handleApplyChatPolicy}
        applying={policyApplying}
      />
    </div>
  )
}

function KannaLayout({ ports = {} }: { ports?: AppPorts } = {}) {
  return (
    <AppGlobalProvider>
      <KannaLayoutInner ports={ports} />
    </AppGlobalProvider>
  )
}

function AuthedApp() {
  const auth = useAppAuthState()

  if (auth.state.status === "checking") {
    return <AppBootstrap label="Checking session" />
  }

  if (auth.state.status === "locked") {
    return <PasswordScreen error={auth.state.error} onSubmit={auth.submitPassword} />
  }

  return (
    <KannaSocketProvider>
      <Routes>
        <Route element={<KannaLayout />}>
          <Route path="/settings" element={<Navigate to="/settings/general" replace />} />
          {WORKSPACE_PATHS.map((path) => (
            <Route key={path} path={path} element={<DeferredRoute><WorkspacePage /></DeferredRoute>} />
          ))}
          <Route path="*" element={<DeferredRoute><NotFoundPage /></DeferredRoute>} />
        </Route>
      </Routes>
    </KannaSocketProvider>
  )
}

export function App() {
  return (
    <MotionConfig reducedMotion="user">
      <QueryClientProvider client={queryClient}>
        <TooltipProvider>
          <AppDialogProvider>
            <Routes>
              <Route path="/share/:token" element={<SharePage />} />
              <Route path="*" element={<AuthedApp />} />
            </Routes>
            <Toaster />
          </AppDialogProvider>
        </TooltipProvider>
      </QueryClientProvider>
    </MotionConfig>
  )
}
