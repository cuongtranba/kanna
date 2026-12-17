import { memo, useCallback, useEffect, useMemo, useRef, type CSSProperties, type KeyboardEvent as ReactKeyboardEvent, type PointerEvent as ReactPointerEvent } from "react"
import { useShallow } from "zustand/react/shallow"
import { useSidebarSelectionStore } from "../stores/sidebarSelectionStore"
import { FocusScope } from "@radix-ui/react-focus-scope"

function cssVars(vars: Record<`--${string}`, string>): CSSProperties {
  return Object.assign({} satisfies CSSProperties, vars)
}
import { Download, Flower, FoldVertical, PanelLeft, UnfoldVertical, X, Plus, CheckSquare } from "lucide-react"
import { useLocation, useNavigate } from "react-router-dom"
import { APP_NAME } from "../../shared/branding"
import { Button } from "../components/ui/button"
import { HoverHint } from "../components/ui/truncated-text"
import { SidebarUtilityNav, isUtilityRoute } from "./SidebarUtilityNav"
import { RailPrimaryNav } from "./RailPrimaryNav"
import { RailViewToggle, SessionRailSections, useSessionRail } from "../components/chat-ui/sidebar/SessionRailSections"
import { projectOwnerLabels, sessionIndexOf } from "../lib/sessionIndex"
import { usePluginContributionsStore, selectPluginSidebarItems } from "../stores/pluginContributionsStore"
import { ImportSessionsDialog } from "../components/ImportSessionsDialog"
import { fileNameOfPath } from "../lib/pathUtils"
import { cn } from "../lib/utils"
import { SHELL_TOP_BAND_CLASS } from "../lib/shellChrome"
import { ChatRow, type SelectionGesture } from "../components/chat-ui/sidebar/ChatRow"
import { SidebarBulkActionBar } from "../components/chat-ui/sidebar/SidebarBulkActionBar"
import { SidebarMobileActions } from "../components/chat-ui/sidebar/SidebarMobileActions"
import { LocalProjectsSection } from "../components/chat-ui/sidebar/LocalProjectsSection"
import { StacksSection } from "../components/chat-ui/sidebar/StacksSection"
import { StackEditPanels } from "../components/chat-ui/sidebar/StackEditPanels"
import type { StackDraft } from "../components/chat-ui/sidebar/StackCreatePanel"
import { reportCommandFailure } from "../lib/commandFeedback"
import { toError } from "../../shared/errors"
import { StackChatCreateSlot } from "../components/chat-ui/sidebar/StackChatCreateSlot"
import { ArchivedChatsDialog } from "../components/chat-ui/sidebar/ArchivedChatsDialog"
import { createChatKey } from "../components/chat-ui/sidebar/sidebarPendingActions"
import { runPendingAction } from "../stores/pendingActionsStore"
import { getResolvedKeybindings } from "../lib/keybindings"
import type { KeybindingsSnapshot, SidebarData, SidebarChatRow, SidebarProjectGroup, UpdateSnapshot } from "../../shared/types"
import type { SocketStatus } from "./socket"
import type { SidebarActions } from "./useSidebarActions"
import {
  getSidebarJumpTargetIndex,
  getSidebarNumberJumpHint,
  getVisibleSidebarChats,
  isSidebarModifierShortcut,
  shouldShowSidebarNumberJumpHints,
} from "./sidebarNumberJump"
import { log } from "../../shared/log"
import {
  useKannaSidebarStore,
  clampSidebarWidth,
  DEFAULT_SIDEBAR_WIDTH,
  MIN_SIDEBAR_WIDTH,
  MAX_SIDEBAR_WIDTH,
  SIDEBAR_CONTENT_MIN_WIDTH,
  SIDEBAR_CONTENT_MIN_WIDTH_SETTINGS,
  resolveSidebarWidth,
} from "../stores/kannaSidebarStore"
import { useViewportStore } from "../stores/viewportStore"
import { useKannaStateStore } from "../stores/kannaStateStore"
import { useComposerFocusStore } from "../stores/composerFocusStore"
import type { DomPort } from "../ports/domPort"
import type { TimerPort } from "../ports/timerPort"
import { domAdapter } from "../adapters/dom.adapter"
import { timerAdapter } from "../adapters/timer.adapter"
import { isMobileViewport } from "../lib/viewport"
import { chatPath, PROJECTS_PATH } from "../lib/paneTree"
import { allProjectGroups } from "../../shared/sidebar-data"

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
  onExpand: () => void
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
  onExpand,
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
  const mobileModalOpen = open && isMobileViewport(viewportWidth)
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
    wasMobileModalOpenRef.current = mobileModalOpen
  }, [mobileModalOpen])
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
  const nudgeSidebarWidth = useKannaSidebarStore((s) => s.nudgeSidebarWidth)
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
    if (event.key === "ArrowLeft") nudgeSidebarWidth(-16)
    else if (event.key === "ArrowRight") nudgeSidebarWidth(16)
    else if (event.key === "Home") setSidebarWidthAndPersist(MIN_SIDEBAR_WIDTH)
    else if (event.key === "End") setSidebarWidthAndPersist(MAX_SIDEBAR_WIDTH)
    else if (event.key === "Enter") setSidebarWidthAndPersist(DEFAULT_SIDEBAR_WIDTH)
    else return
    event.preventDefault()
  }, [nudgeSidebarWidth, setSidebarWidthAndPersist])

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

  const renderChatRow = useCallback((chat: SidebarChatRow, ownerLabel?: string) => {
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
        ownerVisible={ownerLabel !== undefined}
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
  const isUtilityPageActive = isUtilityRoute(location.pathname)
  const showDevBadge = updateSnapshot
    ? updateSnapshot.latestVersion === `${updateSnapshot.currentVersion}-dev`
    : false
  return (
    <>
      {collapsed && isUtilityPageActive && (
        <div className="hidden md:flex fixed left-0 top-0 h-full z-40 items-start pt-4 pl-5 border-l border-border/0">
          <div className="flex items-center gap-1">
            <Flower className="size-6 text-logo" />
            <Button
              variant="ghost"
              size="icon"
              onClick={onExpand}
              title="Expand sidebar"
              aria-label="Expand sidebar"
            >
              <PanelLeft className="h-5 w-5" />
            </Button>
          </div>
        </div>
      )}

      <FocusScope key={mobileModalOpen ? "mobile-modal" : "sidebar"} asChild loop trapped={mobileModalOpen}>
      <div
        data-sidebar="open"
        role={mobileModalOpen ? "dialog" : undefined}
        aria-modal={mobileModalOpen ? "true" : undefined}
        aria-label={mobileModalOpen ? "Workspace navigation" : undefined}
        className={cn(
          "fixed inset-0 z-50 bg-background dark:bg-card flex flex-col h-[100dvh] select-none",
          "kanna-sidebar-shell md:relative md:inset-auto md:w-[var(--sidebar-width)] md:mr-0 md:h-[calc(100%-16px)] md:my-2 md:ml-2 md:border md:border-border md:rounded-2xl",
          open ? "flex" : "hidden md:flex",
          collapsed && "md:hidden"
        )}
        style={cssVars({ "--sidebar-width": `${sidebarWidth}px` })}
      >
        <div className={cn(
          "px-[5px] border-b grid grid-cols-[80px_minmax(0,1fr)_80px] items-center md:px-[7px] md:pl-3 md:flex md:justify-between",
          SHELL_TOP_BAND_CLASS,
        )}>
          <div className="md:hidden">
            <Button
              variant="ghost"
              size="icon"
              className="size-10 rounded-lg hover:!border-border/0"
              onClick={onClose}
              title="Close sidebar"
              aria-label="Close sidebar"
            >
              <X className="h-5 w-5" />
            </Button>
          </div>
          <div className="flex items-center justify-self-center gap-2 md:justify-self-auto">
            <HoverHint label="Collapse sidebar">
              <button
                type="button"
                onClick={onCollapse}
                aria-label="Collapse sidebar"
                className="hidden md:flex group/sidebar-collapse relative items-center justify-center h-5 w-5 sm:h-6 sm:w-6"
              >
                <Flower className="absolute inset-0.5 h-4 w-4 sm:h-5 sm:w-5 text-logo transition-[transform,opacity] motion-reduce:transition-none duration-200 ease-out opacity-100 scale-100 group-hover/sidebar-collapse:opacity-0 group-hover/sidebar-collapse:scale-0" />
                <PanelLeft className="absolute inset-0 h-4 w-4 sm:h-6 sm:w-6 text-muted-foreground transition-[transform,opacity] motion-reduce:transition-none duration-200 ease-out opacity-0 scale-0 group-hover/sidebar-collapse:opacity-100 group-hover/sidebar-collapse:scale-80 hover:opacity-50" />
              </button>
            </HoverHint>
            <Flower className="h-5 w-5 sm:h-6 sm:w-6 text-logo md:hidden" />
            <span className="font-logo text-base sm:text-md text-foreground">{APP_NAME}</span>
          </div>
          <div className="flex items-center justify-self-end md:justify-self-auto">
            <SidebarMobileActions onClose={onClose} />
            {showDevBadge ? (
              <HoverHint label="Development build">
                <span className="mr-1 hidden md:inline-flex items-center rounded-full border border-border bg-muted px-2 py-0.5 text-xs font-bold tracking-wider text-muted-foreground">
                  DEV
                </span>
              </HoverHint>
            ) : null}
            {onImportClaudeSessions ? (
              <Button
                variant="ghost"
                size="icon"
                onClick={() => setImportDialogOpen(true)}
                disabled={isImporting}
                className="inline-flex size-10 rounded-lg hover:!border-border/0"
                title="Import Claude Code sessions"
                aria-label="Import Claude Code sessions"
              >
                <Download className="size-4" />
              </Button>
            ) : null}
            <Button
              variant="ghost"
              size="icon"
              onClick={() => {
                navigate(PROJECTS_PATH)
                onClose()
                onOpenAddProjectModal()
              }}
              className="hidden md:inline-flex size-10 rounded-lg hover:!border-border/0"
              title="New project"
              aria-label="New project"
            >
              <Plus className="size-4" />
            </Button>
          </div>
        </div>

        <div className="flex min-h-0 flex-1 flex-col overflow-y-auto overflow-x-hidden">
        <RailPrimaryNav
          keybindings={keybindings}
          pluginItems={pluginSidebarItems}
          currentProject={currentProjectId && currentProjectLabel ? { id: currentProjectId, label: currentProjectLabel } : null}
          onCreateChat={onCreateChat}
          onClose={onClose}
          dom={dom}
        />

        <RailViewToggle />

        {allSidebarGroupKeys.length > 0 && (
          <div className="flex items-center justify-between pl-2 pr-2 pt-1 pb-1 shrink-0">
            <button
              type="button"
              onClick={isSelecting ? stopSelecting : startSelecting}
              aria-pressed={isSelecting}
              className="inline-flex items-center gap-1.5 rounded-full border border-border/50 bg-transparent px-2.5 py-1 text-xs font-medium tracking-[0.005em] text-muted-foreground hover:border-border hover:bg-muted/50 hover:text-foreground aria-pressed:border-border aria-pressed:bg-muted/40 aria-pressed:text-foreground transition-colors duration-150 motion-reduce:transition-none focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
            >
              <CheckSquare className="size-3.5" aria-hidden />
              {isSelecting ? "Cancel" : "Select"}
            </button>
            {railView === "projects" ? <button
              type="button"
              onClick={toggleAllSections}
              aria-pressed={allSectionsCollapsed}
              className="group/collapse-all inline-flex items-center gap-1.5 rounded-full border border-border/50 bg-transparent px-2.5 py-1 text-xs font-medium tracking-[0.005em] text-muted-foreground hover:border-border hover:bg-muted/50 hover:text-foreground aria-pressed:border-border aria-pressed:bg-muted/40 aria-pressed:text-foreground transition-colors duration-150 motion-reduce:transition-none focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
            >
              {allSectionsCollapsed ? (
                <>
                  <UnfoldVertical className="size-3.5 text-muted-foreground/80 group-hover/collapse-all:text-foreground group-aria-pressed/collapse-all:text-foreground transition-colors duration-150 motion-reduce:transition-none" aria-hidden />
                  Expand all
                </>
              ) : (
                <>
                  <FoldVertical className="size-3.5 text-muted-foreground/80 group-hover/collapse-all:text-foreground transition-colors duration-150 motion-reduce:transition-none" aria-hidden />
                  Collapse all
                </>
              )}
            </button> : null}
          </div>
        )}

        <div
          ref={scrollContainerRef}
          className="flex-1 min-h-32 overflow-y-auto overflow-x-hidden"
          style={{ WebkitOverflowScrolling: "touch", touchAction: "pan-y" }}
        >
          <div className="p-[7px]">
            {railView === "sessions" ? (
              <SessionRailSections lists={railLists} archivedCount={archivedCount} onClose={onClose} renderChatRow={renderChatRow} />
            ) : null}
            {railView === "projects" && !hasVisibleChats && allGroups.length === 0 ? (
              <p className="text-sm text-muted-foreground p-2 mt-6 text-center">No conversations yet</p>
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
        </div>
        </div>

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
          className={cn(
            "hidden md:block absolute -right-1 top-3 bottom-3 z-20 w-2 cursor-col-resize rounded-full",
            "focus-visible:outline-none"
          )}
          onPointerDown={handleResizeStart}
          onDoubleClick={() => {
            setSidebarWidthAndPersist(DEFAULT_SIDEBAR_WIDTH)
          }}
          onKeyDown={handleResizeKeyDown}
        />
      </div>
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

      {open ? <div className="fixed inset-0 bg-overlay/40 z-40 md:hidden" onClick={onClose} /> : null}
    </>
  )
}

export const KannaSidebar = memo(KannaSidebarImpl)
