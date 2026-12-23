import { memo, useCallback, useEffect, useMemo, useRef, type CSSProperties, type KeyboardEvent as ReactKeyboardEvent, type PointerEvent as ReactPointerEvent } from "react"
import { useShallow } from "zustand/react/shallow"
import { useSidebarSelectionStore } from "#client/stores/sidebarSelectionStore.ts"
import { FocusScope } from "@radix-ui/react-focus-scope"

function cssVars(vars: Record<`--${string}`, string>): CSSProperties {
  return Object.assign({} satisfies CSSProperties, vars)
}
import { useLocation, useNavigate } from "react-router-dom"
import { SidebarUtilityNav } from "#client/app/SidebarUtilityNav.tsx"
import { RailPrimaryNav } from "#client/app/RailPrimaryNav.tsx"
import { RailBrand } from "#client/app/rail/RailBrand.tsx"
import { RailCollapseAll, RailToolbar } from "#client/app/rail/RailToolbar.tsx"
import { SessionRailSections, useSessionRail } from "#client/components/chat-ui/sidebar/SessionRailSections.tsx"
import { projectOwnerLabels, sessionIndexOf } from "#client/lib/sessionIndex.ts"
import { usePluginContributionsStore, selectPluginSidebarItems } from "#client/stores/pluginContributionsStore.ts"
import { ImportSessionsDialog } from "#client/components/ImportSessionsDialog.tsx"
import { fileNameOfPath } from "#client/lib/pathUtils.ts"
import { cn } from "#client/lib/utils.ts"
import { RAIL_DRAWER_WIDTH_PX } from "#client/lib/shellChrome.ts"
import { ChatRow, type SelectionGesture } from "#client/components/chat-ui/sidebar/ChatRow.tsx"
import { SidebarBulkActionBar } from "#client/components/chat-ui/sidebar/SidebarBulkActionBar.tsx"
import { LocalProjectsSection } from "#client/components/chat-ui/sidebar/LocalProjectsSection.tsx"
import { StacksSection } from "#client/components/chat-ui/sidebar/StacksSection.tsx"
import { StackEditPanels } from "#client/components/chat-ui/sidebar/StackEditPanels.tsx"
import type { StackDraft } from "#client/components/chat-ui/sidebar/StackCreatePanel.tsx"
import { reportCommandFailure } from "#client/lib/commandFeedback.ts"
import { toError } from "#shared/errors.ts"
import { StackChatCreateSlot } from "#client/components/chat-ui/sidebar/StackChatCreateSlot.tsx"
import { ArchivedChatsDialog } from "#client/components/chat-ui/sidebar/ArchivedChatsDialog.tsx"
import { createChatKey } from "#client/components/chat-ui/sidebar/sidebarPendingActions.ts"
import { runPendingAction } from "#client/stores/pendingActionsStore.ts"
import { getResolvedKeybindings } from "#client/lib/keybindings.ts"
import type { KeybindingsSnapshot, SidebarData, SidebarChatRow, SidebarProjectGroup, UpdateSnapshot } from "#shared/types.ts"
import type { SocketStatus } from "#client/app/socket.ts"
import type { SidebarActions } from "#client/app/useSidebarActions.ts"
import {
  getSidebarJumpTargetIndex,
  getSidebarNumberJumpHint,
  getVisibleSidebarChats,
  isSidebarModifierShortcut,
  shouldShowSidebarNumberJumpHints,
} from "#client/app/sidebarNumberJump.ts"
import { log } from "#shared/log.ts"
import {
  useKannaSidebarStore,
  clampSidebarWidth,
  DEFAULT_SIDEBAR_WIDTH,
  MIN_SIDEBAR_WIDTH,
  MAX_SIDEBAR_WIDTH,
  SIDEBAR_CONTENT_MIN_WIDTH,
  SIDEBAR_CONTENT_MIN_WIDTH_SETTINGS,
  resolveSidebarWidth,
} from "#client/stores/kannaSidebarStore.ts"
import { useViewportStore } from "#client/stores/viewportStore.ts"
import { useKannaStateStore } from "#client/stores/kannaStateStore.ts"
import { useComposerFocusStore } from "#client/stores/composerFocusStore.ts"
import type { DomPort } from "#client/ports/domPort.ts"
import type { TimerPort } from "#client/ports/timerPort.ts"
import { domAdapter } from "#client/adapters/dom.adapter.ts"
import { timerAdapter } from "#client/adapters/timer.adapter.ts"
import { DRAWER_ATTRIBUTE, isDrawerViewport } from "#client/lib/viewport.ts"
import { chatPath, PROJECTS_PATH } from "#client/lib/paneTree/index.ts"
import { allProjectGroups } from "#shared/sidebar-data.ts"

export { DEFAULT_SIDEBAR_WIDTH, MIN_SIDEBAR_WIDTH, MAX_SIDEBAR_WIDTH, clampSidebarWidth }

const EMPTY_MUTED_CHAT_IDS: string[] = []

export interface KannaSidebarPorts {
  dom?: DomPort
  timer?: TimerPort
}

interface KannaSidebarProps {
  data: SidebarData
  activeChatId: string | null
  connectionStatus: SocketStatus
  open: boolean
  collapsed: boolean
  onClose: () => void
  onCollapse: () => void
  currentProjectId: string | null
  keybindings: KeybindingsSnapshot | null
  actions: SidebarActions
  onEditChatPermissions?: (chatId: string) => void
  onImportClaudeSessions?: () => Promise<void>
  onImportClaudeSessionIds?: (sessionIds: string[]) => Promise<void>
  editorLabel: string
  updateSnapshot: UpdateSnapshot | null
  ports?: KannaSidebarPorts
}

function KannaSidebarImpl({
  data,
  activeChatId,
  connectionStatus,
  open,
  collapsed,
  onClose,
  onCollapse,
  currentProjectId,
  keybindings,
  actions,
  onEditChatPermissions,
  onImportClaudeSessions,
  onImportClaudeSessionIds,
  editorLabel,
  updateSnapshot,
  ports = {},
}: KannaSidebarProps) {
  const {
    onCreateChat,
    onForkChat,
    onRenameChat,
    onArchiveChat,
    onOpenArchivedChat,
    onDeleteChat,
    onArchiveBulkChats,
    onDeleteBulkChats,
    onOpenAddProjectModal,
    onCopyPath,
    onOpenExternalPath,
    onHideProject,
    onDeleteProject,
    onToggleStar,
    onTogglePinChat,
    onSetProjectInstructions,
    onReorderProjectGroups,
    onCreateStack,
    onEditStack,
    onRemoveStack,
    onCreateStackChat,
    onListStackWorktrees,
  } = actions
  const dom = ports.dom ?? domAdapter
  const timer = ports.timer ?? timerAdapter

  const { isSelecting, selectedChatIds, startSelecting, stopSelecting, toggle: toggleSelect, selectRange, selectAll, clearAll } = useSidebarSelectionStore(useShallow((s) => s))

  const location = useLocation()
  const navigate = useNavigate()
  const handleOpenBoards = useCallback(
    (projectId: string) => {
      navigate(`/boards/${projectId}`)
    },
    [navigate],
  )
  const handleOpenStackBoards = useCallback(
    (stackId: string) => {
      navigate(`/boards/stack/${stackId}`)
    },
    [navigate],
  )
  const scrollContainerRef = useRef<HTMLDivElement>(null)
  const resizeStartRef = useRef<{ pointerX: number; width: number } | null>(null)
  const sidebarRestoreFocusRef = useRef<HTMLElement | null>(null)
  const wasMobileModalOpenRef = useRef(false)

  const railView = useKannaSidebarStore((s) => s.railView)
  const collapsedSections = useKannaSidebarStore((s) => s.collapsedSections)
  const expandedGroups = useKannaSidebarStore((s) => s.expandedGroups)
  const nowMs = useKannaSidebarStore((s) => s.nowMs)
  const showNumberJumpHints = useKannaSidebarStore((s) => s.showNumberJumpHints)
  const pluginSidebarItems = usePluginContributionsStore(selectPluginSidebarItems)
  const requestedSidebarWidth = useKannaSidebarStore((s) => s.sidebarWidth)
  const viewportWidth = useViewportStore((s) => s.width)
  const drawerViewport = isDrawerViewport(viewportWidth)
  const mobileModalOpen = open && drawerViewport
  const sidebarWidth = resolveSidebarWidth({
    requestedWidth: requestedSidebarWidth,
    viewportWidth,
    contentMinWidth: location.pathname.startsWith("/settings")
      ? SIDEBAR_CONTENT_MIN_WIDTH_SETTINGS
      : SIDEBAR_CONTENT_MIN_WIDTH,
  })
  const isResizingSidebar = useKannaSidebarStore((s) => s.isResizingSidebar)
  const archivedProjectId = useKannaSidebarStore((s) => s.archivedProjectId)
  const expandedStackIds = useKannaSidebarStore((s) => s.expandedStackIds)

  useEffect(() => dom.addDocumentListener("focusin", (event) => {
    if (!mobileModalOpen && event.target instanceof HTMLElement) {
      sidebarRestoreFocusRef.current = event.target
    }
  }), [dom, mobileModalOpen])

  useEffect(() => {
    if (wasMobileModalOpenRef.current && !mobileModalOpen) {
      sidebarRestoreFocusRef.current?.focus()
    }
    if (!wasMobileModalOpenRef.current && mobileModalOpen) {
      dom.noteDrawerOpened(sidebarRestoreFocusRef.current)
    }
    wasMobileModalOpenRef.current = mobileModalOpen
  }, [dom, mobileModalOpen])
  const stackCreatePanelOpen = useKannaSidebarStore((s) => s.stackCreatePanelOpen)
  const stackEditId = useKannaSidebarStore((s) => s.stackEditId)
  const stackDeleteConfirmId = useKannaSidebarStore((s) => s.stackDeleteConfirmId)
  const isImporting = useKannaSidebarStore((s) => s.isImporting)
  const mutedChatIds = useKannaStateStore((s) => s.pushConfig?.preferences.mutedChatIds ?? EMPTY_MUTED_CHAT_IDS)
  const importDialogOpen = useKannaSidebarStore((s) => s.importDialogOpen)

  const reconcileSidebarGroups = useKannaSidebarStore((s) => s.reconcileSidebarGroups)
  const toggleSectionCollapsed = useKannaSidebarStore((s) => s.toggleSectionCollapsed)
  const toggleGroupExpanded = useKannaSidebarStore((s) => s.toggleGroupExpanded)
  const toggleAllSectionsCollapsed = useKannaSidebarStore((s) => s.toggleAllSectionsCollapsed)
  const revealSidebarChat = useKannaSidebarStore((s) => s.revealSidebarChat)
  const revealedChatId = useKannaSidebarStore((s) => s.revealedChatId)
  const setNowMs = useKannaSidebarStore((s) => s.setNowMs)
  const setShowNumberJumpHints = useKannaSidebarStore((s) => s.setShowNumberJumpHints)
  const setSidebarWidth = useKannaSidebarStore((s) => s.setSidebarWidth)
  const resetSidebarWidth = useKannaSidebarStore((s) => s.resetSidebarWidth)
  const commitSidebarWidth = useKannaSidebarStore((s) => s.commitSidebarWidth)
  const setSidebarWidthAndPersist = useKannaSidebarStore((s) => s.setSidebarWidthAndPersist)
  const setIsResizingSidebar = useKannaSidebarStore((s) => s.setIsResizingSidebar)
  const setArchivedProjectId = useKannaSidebarStore((s) => s.setArchivedProjectId)
  const toggleStackExpanded = useKannaSidebarStore((s) => s.toggleStackExpanded)
  const openStackCreatePanel = useKannaSidebarStore((s) => s.openStackCreatePanel)
  const openStackEditPanel = useKannaSidebarStore((s) => s.openStackEditPanel)
  const closeStackPanel = useKannaSidebarStore((s) => s.closeStackPanel)
  const closeStackPanelFor = useKannaSidebarStore((s) => s.closeStackPanelFor)
  const setStackDeleteConfirmId = useKannaSidebarStore((s) => s.setStackDeleteConfirmId)
  const beginStackChatCreate = useKannaSidebarStore((s) => s.beginStackChatCreate)
  const finishStackChatCreate = useKannaSidebarStore((s) => s.finishStackChatCreate)
  const endStackChatCreateLoading = useKannaSidebarStore((s) => s.endStackChatCreateLoading)
  const setIsImporting = useKannaSidebarStore((s) => s.setIsImporting)
  const setImportDialogOpen = useKannaSidebarStore((s) => s.setImportDialogOpen)

  const resolvedKeybindings = useMemo(() => getResolvedKeybindings(keybindings), [keybindings])

  const allGroups = useMemo(
    () => allProjectGroups({ starredProjectGroups: data.starredProjectGroups, projectGroups: data.projectGroups }),
    [data.starredProjectGroups, data.projectGroups],
  )

  const stackChats = useMemo(() => {
    const out: SidebarChatRow[] = []
    for (const group of allGroups) {
      for (const chat of group.chats) {
        if (chat.stackId) out.push(chat)
      }
    }
    return out
  }, [allGroups])

  const stripStackChats = useCallback((groups: SidebarProjectGroup[]) => {
    return groups.map((group) => {
      const chats = group.chats.filter((c) => !c.stackId)
      if (chats.length === group.chats.length) return group
      const previewChats = group.previewChats.filter((c) => !c.stackId)
      const olderChats = group.olderChats.filter((c) => !c.stackId)
      return { ...group, chats, previewChats, olderChats }
    })
  }, [])

  const starredProjectGroupsWithoutStackChats = useMemo(
    () => stripStackChats(data.starredProjectGroups),
    [data.starredProjectGroups, stripStackChats]
  )

  const projectGroupsWithoutStackChats = useMemo(
    () => stripStackChats(data.projectGroups),
    [data.projectGroups, stripStackChats]
  )

  const { lists: railLists, archivedCount } = useSessionRail(data)
  const sessionIndex = sessionIndexOf(data)
  const projectLabels = useMemo(() => projectOwnerLabels(allGroups), [allGroups])
  const visibleChats = useMemo(
    () => railView === "sessions"
      ? [...railLists.pinned, ...railLists.recent].map((entry, index) => ({ chat: entry.row, visibleIndex: index + 1 }))
      : getVisibleSidebarChats(
        [...starredProjectGroupsWithoutStackChats, ...projectGroupsWithoutStackChats],
        collapsedSections,
        expandedGroups
      ),
    [collapsedSections, starredProjectGroupsWithoutStackChats, projectGroupsWithoutStackChats, expandedGroups, railLists, railView]
  )
  const visibleChatsRef = useRef(visibleChats)
  const visibleIndexByChatId = useMemo(
    () => new Map(visibleChats.map((entry) => [entry.chat.chatId, entry.visibleIndex])),
    [visibleChats]
  )

  const stackProjects = useMemo(
    () => allGroups.map((group) => ({ id: group.groupKey, title: projectLabels.get(group.groupKey) ?? fileNameOfPath(group.localPath) })),
    [allGroups, projectLabels]
  )

  const handleStartStackChat = useCallback(async (stackId: string) => {
    const stack = data.stacks.find((s) => s.id === stackId)
    if (!stack) return
    beginStackChatCreate(stackId)
    try {
      const entries = await Promise.all(
        stack.projectIds.map(async (projectId) => [projectId, await onListStackWorktrees(projectId)] as const)
      )
      finishStackChatCreate(new Map(entries))
    } finally {
      endStackChatCreateLoading()
    }
  }, [data.stacks, onListStackWorktrees, beginStackChatCreate, finishStackChatCreate, endStackChatCreateLoading])

  const handleStackPanelSubmit = useCallback(async (draft: StackDraft) => {
    try {
      await (draft.stackId === null ? onCreateStack(draft) : onEditStack(draft.stackId, draft))
    } catch (failure) {
      const panel = useKannaSidebarStore.getState()
      if (panel.stackCreatePanelOpen && panel.stackEditId === draft.stackId) throw failure
      reportCommandFailure(toError(failure))
      return
    }
    closeStackPanelFor(draft.stackId)
  }, [onEditStack, onCreateStack, closeStackPanelFor])

  const clearStackDeleteConfirm = useCallback(() => setStackDeleteConfirmId(null), [setStackDeleteConfirmId])

  const handleConfirmDeleteStack = useCallback(async (stackId: string) => {
    await onRemoveStack(stackId)
    setStackDeleteConfirmId(null)
  }, [onRemoveStack, setStackDeleteConfirmId])

  const handleOpenArchivedChat = useCallback(async (chatId: string) => {
    await onOpenArchivedChat(chatId)
    setArchivedProjectId(null)
    onClose()
  }, [onOpenArchivedChat, setArchivedProjectId, onClose])

  const handleArchivedDialogOpenChange = useCallback((dialogOpen: boolean) => {
    if (!dialogOpen) setArchivedProjectId(null)
  }, [setArchivedProjectId])

  const handleResizeStart = useCallback((event: ReactPointerEvent<HTMLDivElement>) => {
    event.preventDefault()
    resizeStartRef.current = { pointerX: event.clientX, width: sidebarWidth }
    setIsResizingSidebar(true)
  }, [sidebarWidth, setIsResizingSidebar])

  const handleResizeKeyDown = useCallback((event: ReactKeyboardEvent<HTMLDivElement>) => {
    if (event.key === "ArrowLeft") setSidebarWidthAndPersist(sidebarWidth - 16)
    else if (event.key === "ArrowRight") setSidebarWidthAndPersist(sidebarWidth + 16)
    else if (event.key === "Home") setSidebarWidthAndPersist(MIN_SIDEBAR_WIDTH)
    else if (event.key === "End") setSidebarWidthAndPersist(MAX_SIDEBAR_WIDTH)
    else if (event.key === "Enter") resetSidebarWidth()
    else return
    event.preventDefault()
  }, [resetSidebarWidth, setSidebarWidthAndPersist, sidebarWidth])

  const projectIdByPath = useMemo(
    () => new Map(allGroups.map((group) => [group.localPath, group.groupKey])),
    [allGroups]
  )

  const handleNewLocalChat = useCallback(async (localPath: string) => {
    const projectId = projectIdByPath.get(localPath)
    if (projectId) await onCreateChat(projectId)
  }, [onCreateChat, projectIdByPath])

  const activeVisibleCount = visibleChats.length
  const archivedProject = useMemo(
    () => allGroups.find((group) => group.groupKey === archivedProjectId) ?? null,
    [archivedProjectId, allGroups]
  )

  useEffect(() => {
    visibleChatsRef.current = visibleChats
  }, [visibleChats])

  useEffect(() => {
    reconcileSidebarGroups(allGroups)
    if (activeChatId) revealSidebarChat(activeChatId, allGroups)
  }, [activeChatId, allGroups, reconcileSidebarGroups, revealSidebarChat])

  const allSidebarGroupKeys = useMemo(
    () => allGroups.map((g) => g.groupKey),
    [allGroups]
  )
  const allSectionsCollapsed = allSidebarGroupKeys.length > 0
    && allSidebarGroupKeys.every((key) => collapsedSections.has(key))

  const toggleAllSections = useCallback(() => {
    toggleAllSectionsCollapsed(allSidebarGroupKeys)
  }, [allSidebarGroupKeys, toggleAllSectionsCollapsed])

  const shownSelectedChatIds = useMemo(
    () => visibleChats.flatMap((entry) => (selectedChatIds.has(entry.chat.chatId) ? [entry.chat.chatId] : [])),
    [selectedChatIds, visibleChats],
  )

  const handleBulkDelete = useCallback(async () => {
    if (!shownSelectedChatIds.length) return
    if (await onDeleteBulkChats(shownSelectedChatIds)) stopSelecting()
  }, [shownSelectedChatIds, onDeleteBulkChats, stopSelecting])

  const handleBulkArchive = useCallback(async () => {
    if (!shownSelectedChatIds.length) return
    await onArchiveBulkChats(shownSelectedChatIds)
    stopSelecting()
  }, [shownSelectedChatIds, onArchiveBulkChats, stopSelecting])

  const handleSelectionGesture = useCallback((chatId: string, gesture: SelectionGesture) => {
    if (gesture === "toggle") {
      toggleSelect(chatId)
      return
    }
    const activeEntry = visibleChats.find((entry) => entry.chat.chatId === activeChatId)
    selectRange(visibleChats.map((entry) => entry.chat.chatId), chatId, activeEntry?.chat.chatId ?? null)
  }, [activeChatId, selectRange, toggleSelect, visibleChats])

  const handleSelectAll = useCallback(() => {
    const allIds = visibleChats.map((e) => e.chat.chatId)
    if (shownSelectedChatIds.length === allIds.length) clearAll()
    else selectAll(allIds)
  }, [clearAll, selectAll, shownSelectedChatIds, visibleChats])

  const renderChatRow = useCallback((chat: SidebarChatRow, ownerLabel?: string, ownerVisible?: boolean) => {
    const visibleIndex = visibleIndexByChatId.get(chat.chatId)

    return (
      <ChatRow
        key={chat._id}
        chat={chat}
        activeChatId={activeChatId}
        nowMs={nowMs}
        shortcutHint={visibleIndex ? getSidebarNumberJumpHint(resolvedKeybindings, visibleIndex) : null}
        showShortcutHint={showNumberJumpHints}
        onSelectChat={(chatId) => {
          navigate(chatPath(chatId))
          onClose()
        }}
        onRenameChat={() => onRenameChat(chat)}
        onOpenInFinder={() => onOpenExternalPath("open_finder", chat.localPath)}
        onForkChat={() => onForkChat(chat)}
        onArchiveChat={() => onArchiveChat(chat)}
        onTogglePin={onTogglePinChat}
        onDeleteChat={() => onDeleteChat(chat)}
        onEditPermissions={onEditChatPermissions}
        silent={mutedChatIds.includes(chat.chatId)}
        isSelected={isSelecting ? selectedChatIds.has(chat.chatId) : undefined}
        isSelecting={isSelecting}
        onSelectionGesture={(gesture) => handleSelectionGesture(chat.chatId, gesture)}
        ownerLabel={ownerLabel ?? sessionIndex.byId.get(chat.chatId)?.owner.label}
        ownerVisible={ownerVisible}
        duplicateTag={sessionIndex.byId.get(chat.chatId)?.duplicateTag ?? undefined}
      />
    )
  }, [sessionIndex, activeChatId, isSelecting, mutedChatIds, navigate, nowMs, onArchiveChat, onClose, onDeleteChat, onEditChatPermissions, onForkChat, onOpenExternalPath, onRenameChat, onTogglePinChat, resolvedKeybindings, selectedChatIds, showNumberJumpHints, handleSelectionGesture, visibleIndexByChatId])

  useEffect(() => {
    const intervalId = timer.setInterval(() => {
      setNowMs(Date.now())
    }, 30_000)

    return () => timer.clearInterval(intervalId)
  }, [setNowMs, timer])

  useEffect(() => {
    function handleKeyDown(event: KeyboardEvent) {
      setShowNumberJumpHints(shouldShowSidebarNumberJumpHints(resolvedKeybindings, event))

      if (event.key === "Escape" && mobileModalOpen) {
        event.preventDefault()
        onClose()
        return
      }

      if (isSidebarModifierShortcut(resolvedKeybindings, "createChatInCurrentProject", event)) {
        if (!currentProjectId) {
          return
        }

        event.preventDefault()
        runPendingAction(createChatKey(currentProjectId), () => onCreateChat(currentProjectId))
        return
      }

      if (isSidebarModifierShortcut(resolvedKeybindings, "openAddProject", event)) {
        event.preventDefault()
        navigate(PROJECTS_PATH)
        onClose()
        onOpenAddProjectModal()
        return
      }

      if (isSidebarModifierShortcut(resolvedKeybindings, "newStack", event)) {
        event.preventDefault()
        openStackCreatePanel()
        return
      }

      if (isSidebarModifierShortcut(resolvedKeybindings, "newStackChat", event)) {
        event.preventDefault()
        return
      }

      const targetIndex = getSidebarJumpTargetIndex(resolvedKeybindings, event)
      if (targetIndex === null) {
        return
      }

      const targetChat = visibleChatsRef.current[targetIndex - 1]?.chat
      if (!targetChat) {
        return
      }

      event.preventDefault()
      useComposerFocusStore.getState().requestComposerFocus(targetChat.chatId)
      navigate(chatPath(targetChat.chatId))
      onClose()
    }

    function handleKeyUp(event: KeyboardEvent) {
      setShowNumberJumpHints(shouldShowSidebarNumberJumpHints(resolvedKeybindings, event))
    }

    function clearHints() {
      setShowNumberJumpHints(false)
    }

    const removeKeyDown = dom.addWindowListener("keydown", handleKeyDown)
    const removeKeyUp = dom.addWindowListener("keyup", handleKeyUp)
    const removeBlur = dom.addWindowListener("blur", clearHints)

    return () => {
      removeKeyDown()
      removeKeyUp()
      removeBlur()
    }
  }, [currentProjectId, dom, mobileModalOpen, navigate, onClose, onCreateChat, onOpenAddProjectModal, resolvedKeybindings, setShowNumberJumpHints, openStackCreatePanel])

  useEffect(() => {
    if (!activeChatId || !scrollContainerRef.current) return

    timer.requestAnimationFrame(() => {
      const container = scrollContainerRef.current
      const found = container?.querySelector(`[data-chat-id="${activeChatId}"]`)
      const activeElement = found instanceof HTMLElement ? found : null
      if (!activeElement || !container) return

      const elementRect = activeElement.getBoundingClientRect()
      const containerRect = container.getBoundingClientRect()

      if (elementRect.top < containerRect.top + 38) {
        const relativeTop = elementRect.top - containerRect.top + container.scrollTop
        container.scrollTo({ top: relativeTop - 38, behavior: "smooth" })
      } else if (elementRect.bottom > containerRect.bottom) {
        const elementCenter = elementRect.top + elementRect.height / 2 - containerRect.top + container.scrollTop
        const containerCenter = container.clientHeight / 2
        container.scrollTo({ top: elementCenter - containerCenter, behavior: "smooth" })
      }
    })
  }, [activeChatId, revealedChatId, timer])

  useEffect(() => {
    if (!isResizingSidebar) return

    const previousCursor = dom.getBodyStyle("cursor")
    const previousUserSelect = dom.getBodyStyle("user-select")
    dom.setBodyStyle("cursor", "col-resize")
    dom.setBodyStyle("user-select", "none")

    function handlePointerMove(event: PointerEvent) {
      const resizeStart = resizeStartRef.current
      if (!resizeStart) return
      setSidebarWidth(clampSidebarWidth(resizeStart.width + event.clientX - resizeStart.pointerX))
    }

    function handlePointerUp() {
      setIsResizingSidebar(false)
      resizeStartRef.current = null
      commitSidebarWidth()
    }

    const removePointerMove = dom.addWindowListener("pointermove", handlePointerMove)
    const removePointerUp = dom.addWindowListener("pointerup", handlePointerUp)

    return () => {
      removePointerMove()
      removePointerUp()
      dom.setBodyStyle("cursor", previousCursor)
      dom.setBodyStyle("user-select", previousUserSelect)
    }
  }, [dom, isResizingSidebar, setSidebarWidth, setIsResizingSidebar, commitSidebarWidth])

  const handleImportAll = useCallback(async () => {
    if (isImporting || !onImportClaudeSessions) return
    setIsImporting(true)
    try {
      await onImportClaudeSessions()
    } catch (error) {
      log.error("[kanna/import] failed", String(error))
    } finally {
      setIsImporting(false)
      setImportDialogOpen(false)
    }
  }, [isImporting, onImportClaudeSessions, setIsImporting, setImportDialogOpen])

  const handleImportSessionIds = useCallback(async (sessionIds: string[]) => {
    if (isImporting || !onImportClaudeSessionIds) return
    setIsImporting(true)
    try {
      await onImportClaudeSessionIds(sessionIds)
    } catch (error) {
      log.error("[kanna/import] failed", String(error))
    } finally {
      setIsImporting(false)
      setImportDialogOpen(false)
    }
  }, [isImporting, onImportClaudeSessionIds, setIsImporting, setImportDialogOpen])

  const currentProjectLabel = currentProjectId ? projectLabels.get(currentProjectId) : undefined
  const projectSectionProps = {
    editorLabel,
    collapsedSections,
    expandedGroups,
    onToggleSection: toggleSectionCollapsed,
    onToggleExpandedGroup: toggleGroupExpanded,
    renderChatRow,
    onShowArchivedProject: setArchivedProjectId,
    onNewLocalChat: handleNewLocalChat,
    onCopyPath,
    onOpenExternalPath,
    onHideProject,
    onDeleteProject,
    onOpenBoards: handleOpenBoards,
    onToggleStar,
    onSetInstructions: onSetProjectInstructions,
    projectLabels,
    isConnected: connectionStatus === "connected",
  }
  const hasVisibleChats = activeVisibleCount > 0
  const showDevBadge = updateSnapshot
    ? updateSnapshot.latestVersion === `${updateSnapshot.currentVersion}-dev`
    : false
  return (
    <>
      <FocusScope key={mobileModalOpen ? "mobile-modal" : "sidebar"} asChild loop={mobileModalOpen} trapped={mobileModalOpen}>
      <aside
        data-sidebar="open"
        {...{ [DRAWER_ATTRIBUTE]: "" }}
        role={mobileModalOpen ? "dialog" : undefined}
        aria-modal={mobileModalOpen ? "true" : undefined}
        aria-label={mobileModalOpen ? "Workspace navigation" : undefined}
        inert={drawerViewport && !open ? true : undefined}
        className={cn(
          "kanna-sidebar-shell flex-col gap-[3px] overflow-y-auto overflow-x-hidden bg-shell px-[13px] py-3 select-none",
          "max-rail:fixed max-rail:inset-y-0 max-rail:left-0 max-rail:z-50 max-rail:h-[100dvh] max-rail:w-[var(--rail-drawer-width)]",
          "rail:relative rail:h-full rail:w-[var(--sidebar-width)] rail:shrink-0",
          open ? "flex" : "hidden rail:flex",
          collapsed && "rail:hidden"
        )}
        style={cssVars({ "--sidebar-width": `${sidebarWidth}px`, "--rail-drawer-width": `${RAIL_DRAWER_WIDTH_PX}px` })}
      >
        <RailBrand showDevBadge={showDevBadge} drawer={drawerViewport} onCollapse={onCollapse} onClose={onClose} />

        <RailPrimaryNav
          keybindings={keybindings}
          pluginItems={pluginSidebarItems}
          currentProject={currentProjectId && currentProjectLabel ? { id: currentProjectId, label: currentProjectLabel } : null}
          onCreateChat={onCreateChat}
          onClose={onClose}
          dom={dom}
        />

        <div
          ref={scrollContainerRef}
          className="flex min-h-32 flex-1 flex-col overflow-y-auto overflow-x-hidden"
          style={{ WebkitOverflowScrolling: "touch", touchAction: "pan-y" }}
        >
            {railView === "sessions" ? (
              <SessionRailSections lists={railLists} archivedCount={archivedCount} onClose={onClose} renderChatRow={renderChatRow} />
            ) : null}
            {railView === "projects" && allSidebarGroupKeys.length > 0 ? (
              <div className="mt-[25px]">
                <RailCollapseAll allCollapsed={allSectionsCollapsed} onToggle={toggleAllSections} />
              </div>
            ) : null}
            {railView === "projects" && !hasVisibleChats && allGroups.length === 0 ? (
              <p className="mt-6 p-2 text-center text-13 text-muted-foreground">No conversations yet</p>
            ) : null}

            {railView === "projects" ? <>
            <StacksSection
              stacks={data.stacks}
              projects={stackProjects}
              expandedStackIds={expandedStackIds}
              onToggleExpanded={toggleStackExpanded}
              onOpenCreatePanel={openStackCreatePanel}
              onOpenStackMenu={openStackEditPanel}
              onOpenBoards={handleOpenStackBoards}
              onDeleteStack={(stackId) => setStackDeleteConfirmId(stackId)}
              onStartChat={handleStartStackChat}
              renderChatCreate={(stack) => <StackChatCreateSlot stack={stack} projects={stackProjects} onCreateStackChat={onCreateStackChat} />}
              renderChatRow={renderChatRow}
              chats={stackChats}
            />
            </> : null}

            <StackEditPanels
              stacks={data.stacks}
              projects={stackProjects}
              createPanelOpen={stackCreatePanelOpen}
              editId={stackEditId}
              deleteConfirmId={stackDeleteConfirmId}
              onSubmit={handleStackPanelSubmit}
              onCancel={closeStackPanel}
              onConfirmDelete={handleConfirmDeleteStack}
              onCancelDelete={clearStackDeleteConfirm}
            />

            {railView === "projects" ? <>

            {starredProjectGroupsWithoutStackChats.length > 0 && (
              <LocalProjectsSection
                {...projectSectionProps}
                projectGroups={starredProjectGroupsWithoutStackChats}
                heading="Starred"
              />
            )}

            <LocalProjectsSection
              {...projectSectionProps}
              projectGroups={projectGroupsWithoutStackChats}
              heading="Projects"
              onReorderGroups={onReorderProjectGroups}
            />
            </> : null}
        </div>

        <RailToolbar
          canSelect={allSidebarGroupKeys.length > 0}
          isSelecting={isSelecting}
          onToggleSelecting={isSelecting ? stopSelecting : startSelecting}
        />

        {isSelecting && (
          <SidebarBulkActionBar
            selectedCount={shownSelectedChatIds.length}
            visibleChatCount={visibleChats.length}
            onSelectAll={handleSelectAll}
            onArchive={handleBulkArchive}
            onDelete={handleBulkDelete}
          />
        )}

        <SidebarUtilityNav
          onClose={onClose}
          connectionStatus={connectionStatus}
        />

        <div
          role="separator"
          aria-orientation="vertical"
          aria-label="Resize sidebar"
          aria-valuenow={sidebarWidth}
          aria-valuemin={MIN_SIDEBAR_WIDTH}
          aria-valuemax={MAX_SIDEBAR_WIDTH}
          tabIndex={0}
          className="absolute -right-1 top-3 bottom-3 z-20 hidden w-2 cursor-col-resize rounded-full focus-visible:outline-none rail:block"
          onPointerDown={handleResizeStart}
          onDoubleClick={resetSidebarWidth}
          onKeyDown={handleResizeKeyDown}
        />
      </aside>
      </FocusScope>

      <ArchivedChatsDialog
        project={archivedProject}
        nowMs={nowMs}
        onOpenChange={handleArchivedDialogOpenChange}
        onOpenChat={handleOpenArchivedChat}
      />

      {onImportClaudeSessions ? (
        <ImportSessionsDialog
          open={importDialogOpen}
          busy={isImporting}
          onClose={() => setImportDialogOpen(false)}
          onImportAll={handleImportAll}
          onImportSessions={handleImportSessionIds}
        />
      ) : null}

      <div
        aria-hidden
        className={cn("kanna-drawer-scrim fixed inset-0 z-40 bg-scrim rail:hidden", open ? "block" : "hidden pointer-events-none")}
        onClick={onClose}
      />
    </>
  )
}

export const KannaSidebar = memo(KannaSidebarImpl)
