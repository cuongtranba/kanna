import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, type RefObject } from "react"
import type { DomPort } from "#client/ports/domPort.ts"
import type { TimerPort } from "#client/ports/timerPort.ts"
import { domAdapter } from "#client/adapters/dom.adapter.ts"
import { timerAdapter } from "#client/adapters/timer.adapter.ts"
import { useNavigate, useOutletContext, useParams } from "react-router-dom"
import { InspectorPane } from "#client/app/ChatPage/InspectorPane.tsx"
import { useJumpTargetRouting } from "#client/app/ChatPage/useJumpTargetRouting.ts"
import { actionMatchesEvent, getResolvedKeybindings } from "#client/lib/keybindings.ts"
import { DEFAULT_RIGHT_SIDEBAR_SIZE, DEFAULT_RIGHT_SIDEBAR_VISIBILITY_STATE, useRightSidebarStore } from "#client/stores/rightSidebarStore.ts"
import { selectChatSlice, useChatStateStore } from "#client/stores/chatStateStore.ts"
import { allProjectGroups, type SidebarGroupLists } from "#shared/sidebar-data.ts"
import {
  DEFAULT_PROJECT_TERMINAL_LAYOUT,
  findTerminalOwner,
  useTerminalLayoutStore,
} from "#client/stores/terminalLayoutStore.ts"
import { useProjectPanelVisibility } from "#client/stores/projectPanelVisibility.ts"
import { selectMinColumnWidth, selectScrollbackLines, useAppSettingsStore } from "#client/stores/appSettingsStore.ts"
import { useChatPageStore } from "#client/stores/chatPageStore.ts"
import type { KannaState } from "#client/app/useKannaState.ts"
import { TerminalWorkspace } from "#client/components/chat-ui/TerminalWorkspace.tsx"
import { useRightSidebarProps } from "#client/app/ChatPage/useRightSidebarProps.ts"
import { buildTabId, collectPanes, findPaneContainingTab, type PaneLayout, type SplitPosition } from "#client/lib/paneTree/index.ts"
import { usePaneLayoutStore } from "#client/stores/paneLayoutStore.ts"
import { useViewportStore } from "#client/stores/viewportStore.ts"
import { isMobileViewport } from "#client/lib/viewport.ts"
import { useComposerFocusStore } from "#client/stores/composerFocusStore.ts"
import { useInspectorStore } from "#client/stores/inspectorStore.ts"
import { SplitContainer } from "#client/components/panes/SplitContainer.tsx"
import { PaneShell, type SplitArgs } from "#client/components/panes/PaneShell.tsx"
import { isTypingTarget, resolvePaneCommand } from "#client/components/panes/paneKeyboard.ts"
import { PaneDndProvider } from "#client/components/panes/PaneDndProvider.tsx"
import { TabSwitcher } from "#client/components/panes/TabSwitcher.tsx"
import { useTabSwitcherHotkeys } from "#client/hooks/useTabSwitcherHotkeys.ts"
import type { PaneContentRegistry } from "#client/components/panes/paneContentRegistry.ts"
import type { TabPresentationContext } from "#client/components/panes/tabPresentation.ts"
import { buildTabPresentationContext } from "#client/app/ChatPage/tabPresentationContext.ts"
import { buildBoardChatFacts } from "#client/lib/boards/boardChatFacts.ts"
import { useBoardsStore } from "#client/stores/boardsStore.ts"
import { selectPluginSidebarItems, usePluginContributionsStore } from "#client/stores/pluginContributionsStore.ts"
import { ChatTabRoot } from "#client/app/ChatPage/ChatTabRoot.tsx"
import { useRouteTabSync } from "#client/app/ChatPage/useRouteTabSync.ts"
import { PageTabContent } from "#client/components/panes/PageTabContent.tsx"
import { BoardPane } from "#client/components/boards/BoardPane.tsx"
import { ChatTabContent } from "#client/app/ChatPage/ChatTabContent.tsx"
import { projectOpenExternalKey } from "#client/app/ChatPage/projectActionKeys.ts"
import { pendingActionKey, runPendingAction } from "#client/stores/pendingActionsStore.ts"
import { errorMessage } from "#shared/errors.ts"
import { reportCommandFailure } from "#client/lib/commandFeedback.ts"

export const CHAT_PAGE_LAYOUT_ROOT_CLASS = "flex-1 flex flex-col min-h-0 min-w-0 relative"

function focusedChatId(layout: PaneLayout): string | null {
  const pane = collectPanes(layout.root).find((p) => p.id === layout.focusedPaneId)
  const tab = pane?.tabs.find((t) => t.tabId === pane.focusedTabId)
  return tab?.target.kind === "chat" ? tab.target.chatId : null
}

function projectIdOfChat(chatId: string, sidebar: SidebarGroupLists): string | null {
  const runtime = selectChatSlice(useChatStateStore.getState(), chatId).chatSnapshot?.runtime
  if (runtime?.chatId === chatId) return runtime.projectId
  return allProjectGroups(sidebar).find((group) => [...group.chats, ...group.previewChats, ...group.olderChats].some((chat) => chat.chatId === chatId))?.groupKey ?? null
}

function useLayoutWidth(ref: RefObject<HTMLDivElement | null>) {
  const layoutWidth = useChatPageStore((s) => s.layoutWidth)
  const setLayoutWidth = useChatPageStore((s) => s.setLayoutWidth)

  useLayoutEffect(() => {
    const element = ref.current
    if (!element) return

    const updateWidth = () => {
      const nextWidth = element.clientWidth
      const current = useChatPageStore.getState().layoutWidth
      if (Math.abs(current - nextWidth) >= 1) {
        setLayoutWidth(nextWidth)
      }
    }

    const observer = new ResizeObserver(updateWidth)
    observer.observe(element)
    updateWidth()

    return () => observer.disconnect()
  }, [ref, setLayoutWidth])

  return layoutWidth
}

export interface ChatPagePorts {
  dom?: DomPort
  timer?: TimerPort
}

export function WorkspacePage({ ports = {} }: { ports?: ChatPagePorts } = {}) {
  const dom = ports.dom ?? domAdapter
  const timer = ports.timer ?? timerAdapter
  const state = useOutletContext<KannaState>()
  const layoutRootRef = useRef<HTMLDivElement>(null)
  const projectId = state.activeProjectId
  const activeChatId = state.activeChatId
  const { boardId: routeBoardId } = useParams<{ boardId?: string }>()
  const navigate = useNavigate()
  const sidebarData = state.sidebarData
  const handleOpenExternal = state.handleOpenExternal
  const terminalProjects = useTerminalLayoutStore((store) => store.projects)
  const boardsByOwner = useBoardsStore((store) => store.boardsByOwner)
  const boardViews = useBoardsStore((store) => store.viewByBoard)
  const pluginSidebarItems = usePluginContributionsStore(selectPluginSidebarItems)
  const { terminalLayout, showRightSidebar } = useProjectPanelVisibility(projectId)
  const globalRightSidebarSize = useRightSidebarStore((store) => store.size)
  const addTerminal = useTerminalLayoutStore((store) => store.addTerminal)
  const removeTerminal = useTerminalLayoutStore((store) => store.removeTerminal)
  const toggleVisibility = useTerminalLayoutStore((store) => store.toggleVisibility)
  const setTerminalSizes = useTerminalLayoutStore((store) => store.setTerminalSizes)
  const toggleRightSidebar = useRightSidebarStore((store) => store.toggleVisibility)
  const scrollback = useAppSettingsStore(selectScrollbackLines)
  const minColumnWidth = useAppSettingsStore(selectMinColumnWidth)
  const resolvedKeybindings = useMemo(() => getResolvedKeybindings(state.keybindings), [state.keybindings])


  const paneLayout = usePaneLayoutStore((s) => s.layout)
  useJumpTargetRouting()
  const workspaceHasTabs = useMemo(
    () => collectPanes(paneLayout.root).some((pane) => pane.tabs.length > 0),
    [paneLayout],
  )

  const seedFromLegacy = usePaneLayoutStore((s) => s.seedFromLegacy)
  const focusPane = usePaneLayoutStore((s) => s.focusPane)
  const focusTab = usePaneLayoutStore((s) => s.focusTab)
  const closeTab = usePaneLayoutStore((s) => s.closeTab)
  const splitPane = usePaneLayoutStore((s) => s.splitPane)
  const setGroupSizes = usePaneLayoutStore((s) => s.setGroupSizes)
  const focusAdjacentPane = usePaneLayoutStore((s) => s.focusAdjacentPane)
  const resizeFocusedPane = usePaneLayoutStore((s) => s.resizeFocusedPane)
  const cycleFocusedPaneTab = usePaneLayoutStore((s) => s.cycleFocusedPaneTab)
  const closeFocusedTab = usePaneLayoutStore((s) => s.closeFocusedTab)
  const splitFocusedPane = usePaneLayoutStore((s) => s.splitFocusedPane)
  const moveTabToPane = usePaneLayoutStore((s) => s.moveTabToPane)
  const placeTab = usePaneLayoutStore((s) => s.placeTab)
  const shiftTab = usePaneLayoutStore((s) => s.shiftTab)
  const openTab = usePaneLayoutStore((s) => s.openTab)
  const openTabBeside = usePaneLayoutStore((s) => s.openTabBeside)
  const isPhone = useViewportStore((s) => isMobileViewport(s.width))
  const getPaneLayout = usePaneLayoutStore((s) => s.getLayout)
  const requestComposerFocus = useComposerFocusStore((s) => s.requestComposerFocus)

  useEffect(() => {
    if (!projectId) return
    seedFromLegacy({
      terminals: terminalLayout.terminals,
      mainSizes: terminalLayout.mainSizes,
      terminalSizes: terminalLayout.terminals.map((t) => t.size),
      changesVisible: showRightSidebar,
      changesSizePercent: globalRightSidebarSize ?? DEFAULT_RIGHT_SIDEBAR_SIZE,
    })
  }, [projectId, seedFromLegacy, terminalLayout, showRightSidebar, globalRightSidebarSize])

  useEffect(() => {
    const tabs = collectPanes(getPaneLayout().root).flatMap((pane) => pane.tabs)

    for (const terminal of terminalLayout.terminals) {
      const known = tabs.some(
        (tab) => tab.target.kind === "terminal" && tab.target.terminalId === terminal.id,
      )
      if (!known) openTab({ kind: "terminal", terminalId: terminal.id })
    }

    for (const tab of tabs) {
      if (tab.target.kind === "terminal" && !findTerminalOwner(terminalProjects, tab.target.terminalId)) {
        closeTab(tab.tabId)
      }
    }

    const changesTab = tabs.find((tab) => tab.target.kind === "changes")
    if (projectId && showRightSidebar && !changesTab) {
      if (isPhone) openTab({ kind: "changes" })
      else openTabBeside({ kind: "changes" }, "right")
    }
    if (projectId && !showRightSidebar && changesTab) closeTab(changesTab.tabId)
  }, [
    terminalLayout.terminals,
    terminalProjects,
    projectId,
    showRightSidebar,
    isPhone,
    openTab,
    openTabBeside,
    closeTab,
    getPaneLayout,
  ])

  const { routePage, syncUrlToFocusedTab, closeRoutedTab } = useRouteTabSync({ activeChatId, routeBoardId, dom })

  const switchToFocusedChat = useCallback(() => {
    syncUrlToFocusedTab()
    const chatId = focusedChatId(getPaneLayout())
    if (chatId) requestComposerFocus(chatId)
  }, [getPaneLayout, requestComposerFocus, syncUrlToFocusedTab])

  const handleSelectTab = useCallback(
    (tabId: string) => {
      focusTab(tabId)
      switchToFocusedChat()
    },
    [focusTab, switchToFocusedChat],
  )
  useTabSwitcherHotkeys(resolvedKeybindings, workspaceHasTabs, handleSelectTab, dom)
  const handleSplitPane = useCallback(
    ({ tabId, paneId, position }: SplitArgs) => {
      splitPane({ tabId, targetPaneId: paneId, position })
    },
    [splitPane],
  )
  const handleFocusPane = useCallback(
    (paneId: string) => {
      focusPane(paneId)
      syncUrlToFocusedTab()
    },
    [focusPane, syncUrlToFocusedTab],
  )
  const handleResizeGroup = useCallback(
    (groupId: string, sizes: number[]) => { setGroupSizes(groupId, sizes) },
    [setGroupSizes],
  )

  const handleMoveTab = useCallback(
    (tabId: string, toPaneId: string) => { moveTabToPane(tabId, toPaneId) },
    [moveTabToPane],
  )
  const handlePlaceTab = useCallback(
    (tabId: string, targetTabId: string) => { placeTab(tabId, targetTabId) },
    [placeTab],
  )
  const handleShiftTab = useCallback(
    (tabId: string, delta: 1 | -1) => { shiftTab(tabId, delta) },
    [shiftTab],
  )
  const handleSplitWithTab = useCallback(
    (tabId: string, paneId: string, position: SplitPosition) => {
      splitPane({ tabId, targetPaneId: paneId, position })
    },
    [splitPane],
  )

  const presentation = useMemo<TabPresentationContext>(
    () => buildTabPresentationContext({ terminalProjects, sidebarData, boardsByOwner, boardViews, pluginSidebarItems }),
    [terminalProjects, sidebarData, boardsByOwner, boardViews, pluginSidebarItems],
  )

  const boardChatFacts = useMemo(() => buildBoardChatFacts(sidebarData), [sidebarData])


  useLayoutWidth(layoutRootRef)


  const { props: rightSidebarProps, scheduleTerminalDiffRefresh } = useRightSidebarProps({
    state,
    projectId,
    showRightSidebar,
    ports: { dom, timer },
  })

  const focusedPanelOwner = useCallback(() => {
    const chatId = focusedChatId(getPaneLayout())
    if (!chatId || chatId === activeChatId) return { projectId, chatId: activeChatId }
    return { projectId: projectIdOfChat(chatId, sidebarData), chatId }
  }, [activeChatId, getPaneLayout, projectId, sidebarData])

  const handleToggleEmbeddedTerminal = useCallback(() => {
    const owner = focusedPanelOwner().projectId
    if (!owner) return
    if ((useTerminalLayoutStore.getState().projects[owner]?.terminals.length ?? 0) > 0) {
      toggleVisibility(owner)
      return
    }

    addTerminal(owner)
  }, [addTerminal, focusedPanelOwner, toggleVisibility])

  const requestInspectorFocus = useInspectorStore((store) => store.requestFocus)
  const inspectorFocusPending = useInspectorStore((store) => store.focusRequest !== null)
  const inspectorRevealTabId = useMemo(
    () => (inspectorFocusPending ? collectPanes(paneLayout.root).flatMap((pane) => pane.tabs).find((tab) => tab.target.kind === "changes")?.tabId ?? null : null),
    [inspectorFocusPending, paneLayout],
  )
  const handleToggleRightSidebar = useCallback(() => {
    const owner = focusedPanelOwner()
    if (!owner.projectId) return
    const wasVisible = (useRightSidebarStore.getState().projects[owner.projectId] ?? DEFAULT_RIGHT_SIDEBAR_VISIBILITY_STATE).isVisible
    toggleRightSidebar(owner.projectId)
    if (!wasVisible) requestInspectorFocus("if-lost")
    else if (owner.chatId) requestComposerFocus(owner.chatId)
  }, [focusedPanelOwner, requestComposerFocus, requestInspectorFocus, toggleRightSidebar])


  const inspectorTerminals = useMemo(
    () => (projectId ? terminalProjects[projectId]?.terminals ?? [] : []).map((terminal, index) => ({
      id: terminal.id,
      title: presentation.terminalTitles?.[terminal.id] ?? `Terminal ${index + 1}`,
    })),
    [presentation.terminalTitles, projectId, terminalProjects],
  )

  const handleShowTerminal = useCallback((terminalId: string) => {
    openTab({ kind: "terminal", terminalId })
  }, [openTab])

  const handleNewTerminal = useCallback(() => {
    if (projectId) addTerminal(projectId)
  }, [addTerminal, projectId])

  const handleCloseInspector = useCallback(() => {
    if (projectId && showRightSidebar) toggleRightSidebar(projectId)
    if (activeChatId) requestComposerFocus(activeChatId)
  }, [activeChatId, projectId, requestComposerFocus, showRightSidebar, toggleRightSidebar])

  const handleRemoveTerminal = useCallback((currentProjectId: string, terminalId: string) => {
    const socket = state.socket
    runPendingAction(pendingActionKey("terminal.close", terminalId), async () => {
      try {
        await socket.command({ type: "terminal.close", terminalId })
      } catch (error) {
        reportCommandFailure(new Error(`Failed to close terminal: ${errorMessage(error)}`))
      }
    })
    removeTerminal(currentProjectId, terminalId)
  }, [removeTerminal, state.socket])

  const handleCloseTab = useCallback(
    (tabId: string) => {
      const tab = collectPanes(getPaneLayout().root)
        .flatMap((pane) => pane.tabs)
        .find((candidate) => candidate.tabId === tabId)

      if (tab?.target.kind === "terminal") {
        const owner = findTerminalOwner(terminalProjects, tab.target.terminalId)
        if (owner) handleRemoveTerminal(owner.projectId, tab.target.terminalId)
        else closeTab(tabId)
        return
      }
      if (tab?.target.kind === "changes") {
        if (projectId) toggleRightSidebar(projectId)
        return
      }

      if (tab && (tab.target.kind === "chat" || tab.target.kind === "page")) {
        closeRoutedTab(tabId, tab.target)
        return
      }

      closeTab(tabId)
    },
    [
      projectId,
      terminalProjects,
      closeTab,
      getPaneLayout,
      handleRemoveTerminal,
      toggleRightSidebar,
      closeRoutedTab,
    ],
  )
  useEffect(() => {
    function handleGlobalKeydown(event: KeyboardEvent) {
      if (projectId) {
        if (actionMatchesEvent(resolvedKeybindings, "toggleEmbeddedTerminal", event)) {
          event.preventDefault()
          handleToggleEmbeddedTerminal()
          return
        }

        if (actionMatchesEvent(resolvedKeybindings, "toggleRightSidebar", event)) {
          event.preventDefault()
          handleToggleRightSidebar()
          return
        }

        if (actionMatchesEvent(resolvedKeybindings, "openInFinder", event)) {
          event.preventDefault()
          runPendingAction(projectOpenExternalKey(projectId), () => handleOpenExternal("open_finder"))
          return
        }

        if (actionMatchesEvent(resolvedKeybindings, "openInEditor", event)) {
          event.preventDefault()
          runPendingAction(projectOpenExternalKey(projectId), () => handleOpenExternal("open_editor"))
          return
        }

        if (actionMatchesEvent(resolvedKeybindings, "addSplitTerminal", event)) {
          event.preventDefault()
          addTerminal(projectId)
          return
        }
      }

      const target = event.target
      const command = resolvePaneCommand(
        resolvedKeybindings,
        event,
        isTypingTarget(target instanceof HTMLElement ? target : null),
      )
      if (!command) return

      event.preventDefault()
      switch (command.kind) {
        case "focus":
          focusAdjacentPane(command.direction)
          switchToFocusedChat()
          return
        case "resize":
          resizeFocusedPane(command.direction)
          return
        case "split":
          splitFocusedPane(command.position)
          return
        case "closeTab":
          closeFocusedTab()
          switchToFocusedChat()
          return
        case "cycleTab":
          cycleFocusedPaneTab(command.delta)
          switchToFocusedChat()
      }
    }

    return dom.addWindowListener("keydown", handleGlobalKeydown)
  }, [addTerminal, closeFocusedTab, cycleFocusedPaneTab, dom, focusAdjacentPane, handleOpenExternal, handleToggleEmbeddedTerminal, handleToggleRightSidebar, projectId, resizeFocusedPane, resolvedKeybindings, splitFocusedPane, switchToFocusedChat])


  const handleOpenBoards = useCallback(
    (boardsProjectId: string) => {
      navigate(`/boards/${boardsProjectId}`)
    },
    [navigate],
  )


  const renderBoard = useCallback<PaneContentRegistry["board"]>((target, _pane, _isFocused, isActiveTab) =>
    isActiveTab ? (
      <BoardPane
        boardId={target.boardId}
        socket={state.socket}
        chatFacts={boardChatFacts}
        onOpenBoards={handleOpenBoards}
      />
    ) : null, [boardChatFacts, handleOpenBoards, state.socket])

  const layoutRoot = paneLayout.root
  const renderChat = useCallback<PaneContentRegistry["chat"]>((target, pane, isFocused, isActiveTab) => (
    <ChatTabRoot
      chatId={target.chatId}
      paneId={findPaneContainingTab(layoutRoot, buildTabId(target))?.pane.id ?? pane.id}
      onActivatePane={handleFocusPane}
      timer={timer}
      dom={dom}
    >
      <ChatTabContent
        timer={timer}
        dom={dom}
        onToggleEmbeddedTerminal={handleToggleEmbeddedTerminal}
        onToggleRightSidebar={handleToggleRightSidebar}
        isFocused={isFocused}
        isShown={isActiveTab}
      />
    </ChatTabRoot>
  ), [dom, handleFocusPane, handleToggleEmbeddedTerminal, handleToggleRightSidebar, layoutRoot, timer])

  const renderChanges = useCallback<PaneContentRegistry["changes"]>((_target, _pane, _isFocused, isActiveTab) => (
    <InspectorPane
      shown={isActiveTab}
      state={state}
      rightSidebarProps={rightSidebarProps}
      terminals={inspectorTerminals}
      onShowTerminal={handleShowTerminal}
      onNewTerminal={handleNewTerminal}
      onClose={handleCloseInspector}
    />
  ), [handleCloseInspector, handleNewTerminal, handleShowTerminal, inspectorTerminals, rightSidebarProps, state])

  const renderPage = useCallback<PaneContentRegistry["page"]>((target, _pane, _isFocused, isActiveTab) =>
    isActiveTab ? <PageTabContent target={target} /> : null, [])

  const addSplitTerminalShortcut = resolvedKeybindings.bindings.addSplitTerminal
  const renderTerminal = useCallback<PaneContentRegistry["terminal"]>((target, _pane, isFocused) => {
    const owner = findTerminalOwner(terminalProjects, target.terminalId)
    if (!owner) return null
    const ownerLayout = terminalProjects[owner.projectId] ?? DEFAULT_PROJECT_TERMINAL_LAYOUT
    return (
      <div className="flex h-full min-h-0 min-w-0 flex-1 flex-col">
        <TerminalWorkspace
          projectId={owner.projectId}
          layout={{
            ...ownerLayout,
            terminals: [owner.terminal],
          }}
          onAddTerminal={addTerminal}
          socket={state.socket}
          connectionStatus={state.connectionStatus}
          scrollback={scrollback}
          minColumnWidth={minColumnWidth}
          splitTerminalShortcut={addSplitTerminalShortcut}
          focusRequestVersion={isFocused ? 1 : 0}
          onTerminalCommandSent={scheduleTerminalDiffRefresh}
          onRemoveTerminal={handleRemoveTerminal}
          onTerminalLayout={setTerminalSizes}
        />
      </div>
    )
  }, [addSplitTerminalShortcut, addTerminal, handleRemoveTerminal, minColumnWidth, scheduleTerminalDiffRefresh, scrollback, setTerminalSizes, state.connectionStatus, state.socket, terminalProjects])

  const registry = useMemo<PaneContentRegistry>(
    () => ({ board: renderBoard, chat: renderChat, changes: renderChanges, page: renderPage, terminal: renderTerminal }),
    [renderBoard, renderChanges, renderChat, renderPage, renderTerminal],
  )



  const emptyWorkspace = routePage ? (
    <PageTabContent target={routePage} />
  ) : (
    <ChatTabRoot chatId={state.activeChatId} timer={timer} dom={dom}>
      <ChatTabContent
        timer={timer}
        dom={dom}
        onToggleEmbeddedTerminal={handleToggleEmbeddedTerminal}
        onToggleRightSidebar={handleToggleRightSidebar}
        isFocused
        isShown
      />
    </ChatTabRoot>
  )

  return (
    <div ref={layoutRootRef} className={CHAT_PAGE_LAYOUT_ROOT_CLASS}>
      {workspaceHasTabs ? (
        <PaneDndProvider onMoveTab={handleMoveTab} onSplitWithTab={handleSplitWithTab} onPlaceTab={handlePlaceTab}>
          <SplitContainer
            layout={paneLayout}
            renderPane={(pane, isFocused) => (
              <PaneShell
                pane={pane}
                isFocused={isFocused}
                registry={registry}
                presentation={presentation}
                onSelectTab={handleSelectTab}
                onCloseTab={handleCloseTab}
                onShiftTab={handleShiftTab}
                onSplit={handleSplitPane}
                revealTabId={inspectorRevealTabId}
              />
            )}
            onFocusPane={handleFocusPane}
            onResizeGroup={handleResizeGroup}
          />
          <TabSwitcher
            layout={paneLayout}
            presentation={presentation}
            keybindings={resolvedKeybindings}
            onCommit={handleSelectTab}
            ports={{ dom }}
          />
        </PaneDndProvider>
      ) : (
        emptyWorkspace
      )}
    </div>
  )
}
