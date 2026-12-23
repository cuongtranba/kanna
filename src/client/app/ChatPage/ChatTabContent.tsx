import { useCallback, useEffect, useMemo, useRef, type DragEvent } from "react"
import { turnDurationsFromMessages } from "#client/lib/reduction.ts"
import type { DomPort } from "#client/ports/domPort.ts"
import type { TimerPort } from "#client/ports/timerPort.ts"
import { type LegendListRef } from "@legendapp/list/react"
import { ChatInput, type ChatInputHandle } from "#client/components/chat-ui/ChatInput.tsx"
import { useHeldSendReconciliation } from "#client/components/chat-ui/useHeldSendReconciliation.ts"
import { ChatNavbar } from "#client/components/chat-ui/ChatNavbar.tsx"
import { Card, CardContent } from "#client/components/ui/card.tsx"
import { computeSessionTotals, deriveLatestContextWindowSnapshot } from "#client/lib/contextWindow.ts"
import { getResolvedKeybindings } from "#client/lib/keybindings.ts"
import { useProjectPanelVisibility } from "#client/stores/projectPanelVisibility.ts"
import { selectEditorCommandTemplate, selectEditorPreset, useAppSettingsStore } from "#client/stores/appSettingsStore.ts"
import { useStickyChatFocus } from "#client/app/useStickyChatFocus.ts"
import { usePushFocus } from "#client/app/usePushFocus.ts"
import { useComposerFocusRequest } from "#client/app/ChatPage/useComposerFocusRequest.ts"
import { useChatTabPaneId, useChatTabState } from "#client/app/ChatPage/ChatTabRoot.tsx"
import { pendingDecisionMessageId } from "#client/app/derived.ts"
import { useTranscriptJumpStore } from "#client/stores/transcriptJumpStore.ts"
import { EMPTY_CRON_JOBS, EMPTY_SCHEDULES } from "#client/app/KannaTranscript.tsx"
import { findRetryPromptForResult } from "#client/lib/retryPrompt.ts"
import { useShareStore } from "#client/components/share/share-store.ts"
import { COMPOSE_CHAT_KEY } from "#client/app/useAppGlobalState.ts"
import { ChatTranscriptViewport } from "#client/app/ChatPage/ChatTranscriptViewport.tsx"
import { SessionDetailHeader } from "#client/app/ChatPage/detail/SessionDetailHeader.tsx"
import { SessionActivity } from "#client/app/ChatPage/detail/SessionActivity.tsx"
import { SessionChanges } from "#client/app/ChatPage/detail/SessionChanges.tsx"
import { TranscriptActionsProvider, type TranscriptActionsContextValue } from "#client/app/transcriptActionsContext.tsx"
import {
  hasFileDragTypes,
  EMPTY_STATE_TEXT,
  EMPTY_STATE_TYPING_INTERVAL_MS,
  PANEL_TOGGLE_SETTLE_MS,
  CHAT_NAVBAR_OFFSET_PX,
  TRANSCRIPT_COLUMN_CLASS,
  isTranscriptPinnedToEnd,
} from "#client/app/ChatPage/transcriptViewport.ts"
import { gitInitializeKey, projectOpenExternalKey } from "#client/app/ChatPage/projectActionKeys.ts"
import { useWorkflowsStore, selectRuns } from "#client/stores/workflowsStore.ts"
import { useShallow } from "zustand/react/shallow"
import type { WorkflowRun } from "#shared/workflow-types.ts"
import type { SubagentRunSummary, TranscriptEntry } from "#shared/types.ts"
import { subagentRunEntriesLoader } from "#client/components/messages/subagent-run-entries-context.tsx"
import { useChatPageStore } from "#client/stores/chatPageStore.ts"
import { ChatTabScopedStore } from "#client/stores/chatTabScopedStore.ts"
import { useKannaStateStore } from "#client/stores/kannaStateStore.ts"
import { pendingActionKey, runPendingAction, usePendingAction } from "#client/stores/pendingActionsStore.ts"
import { runDetached } from "#client/lib/runDetached.ts"
import { describeShareFailure } from "#client/components/share/describeShareFailure.ts"
import { surfaceCommandError, withCommandFeedback } from "#client/lib/commandFeedback.ts"
import type { EditorOpenSettings, OpenExternalAction } from "#shared/protocol.ts"
import { isUntitledChat } from "#shared/core-types.ts"
import { harnessOf } from "#shared/harness-profile.ts"
import { allProjectGroups } from "#shared/sidebar-data.ts"

const EMPTY_MUTED_CHAT_IDS: string[] = []
const EMPTY_SUBAGENT_RUNS: Record<string, SubagentRunSummary> = {}



function useEmptyStateTyping(showEmptyState: boolean, activeChatId: string | null, timer: TimerPort) {
  const typedEmptyStateText = useChatPageStore((s) => s.typedEmptyStateText)
  const isEmptyStateTypingComplete = useChatPageStore((s) => s.isEmptyStateTypingComplete)
  const setTypedEmptyStateText = useChatPageStore((s) => s.setTypedEmptyStateText)
  const setIsEmptyStateTypingComplete = useChatPageStore((s) => s.setIsEmptyStateTypingComplete)
  const resetEmptyStateTyping = useChatPageStore((s) => s.resetEmptyStateTyping)

  useEffect(() => {
    if (!showEmptyState) return

    resetEmptyStateTyping()

    let characterIndex = 0
    const interval = timer.setInterval(() => {
      characterIndex += 1
      setTypedEmptyStateText(EMPTY_STATE_TEXT.slice(0, characterIndex))

      if (characterIndex >= EMPTY_STATE_TEXT.length) {
        timer.clearInterval(interval)
        setIsEmptyStateTypingComplete(true)
      }
    }, EMPTY_STATE_TYPING_INTERVAL_MS)

    return () => timer.clearInterval(interval)
  }, [showEmptyState, activeChatId, resetEmptyStateTyping, setTypedEmptyStateText, setIsEmptyStateTypingComplete, timer])

  return { typedEmptyStateText, isEmptyStateTypingComplete }
}

function usePageFileDrop(args: {
  hasSelectedProject: boolean
  onFilesDropped: (files: File[]) => void
}) {
  const isPageFileDragActive = useChatPageStore((s) => s.isPageFileDragActive)
  const setIsPageFileDragActive = useChatPageStore((s) => s.setIsPageFileDragActive)
  const pageFileDragDepthRef = useRef(0)

  const hasDraggedFiles = useCallback((event: DragEvent) => hasFileDragTypes(event.dataTransfer?.types ?? []), [])

  const handleTranscriptDragEnter = useCallback((event: DragEvent) => {
    if (!hasDraggedFiles(event) || !args.hasSelectedProject) return
    event.preventDefault()
    pageFileDragDepthRef.current += 1
    setIsPageFileDragActive(true)
  }, [args.hasSelectedProject, hasDraggedFiles, setIsPageFileDragActive])

  const handleTranscriptDragOver = useCallback((event: DragEvent) => {
    if (!hasDraggedFiles(event) || !args.hasSelectedProject) return
    event.preventDefault()
    event.dataTransfer.dropEffect = "copy"
    if (!isPageFileDragActive) {
      setIsPageFileDragActive(true)
    }
  }, [args.hasSelectedProject, hasDraggedFiles, isPageFileDragActive, setIsPageFileDragActive])

  const handleTranscriptDragLeave = useCallback((event: DragEvent) => {
    if (!hasDraggedFiles(event) || !args.hasSelectedProject) return
    event.preventDefault()
    pageFileDragDepthRef.current = Math.max(0, pageFileDragDepthRef.current - 1)
    if (pageFileDragDepthRef.current === 0) {
      setIsPageFileDragActive(false)
    }
  }, [args.hasSelectedProject, hasDraggedFiles, setIsPageFileDragActive])

  const handleTranscriptDrop = useCallback((event: DragEvent) => {
    if (!hasDraggedFiles(event) || !args.hasSelectedProject) return
    event.preventDefault()
    pageFileDragDepthRef.current = 0
    setIsPageFileDragActive(false)
    args.onFilesDropped([...event.dataTransfer.files])
  }, [args, hasDraggedFiles, setIsPageFileDragActive])

  return {
    isPageFileDragActive,
    handleTranscriptDragEnter,
    handleTranscriptDragOver,
    handleTranscriptDragLeave,
    handleTranscriptDrop,
  }
}


export interface ChatTabContentProps {
  timer: TimerPort
  dom: DomPort
  onToggleEmbeddedTerminal: () => void
  onToggleRightSidebar: () => void
  isFocused: boolean
  isShown: boolean
}

export function ChatTabContent({
  timer,
  dom,
  onToggleEmbeddedTerminal,
  onToggleRightSidebar,
  isFocused,
  isShown,
}: ChatTabContentProps) {
  const state = useChatTabState()

  const transcriptListRef = useRef<LegendListRef | null>(null)
  const isAtEndRef = useRef(true)
  const showScrollTimeoutRef = useRef<number | null>(null)
  const chatCardRef = useRef<HTMLDivElement>(null)
  const chatInputElementRef = useRef<HTMLTextAreaElement>(null)
  const chatInputRef = useRef<ChatInputHandle | null>(null)

  const showScrollToBottom = ChatTabScopedStore.useScopedStore((s) => s.showScrollToBottom)
  const setShowScrollToBottom = ChatTabScopedStore.useScopedStore((s) => s.setShowScrollToBottom)
  const setToolGroupExpanded = ChatTabScopedStore.useScopedStore((s) => s.setToolGroupExpanded)
  const detailView = ChatTabScopedStore.useScopedStore((s) => s.detailView)
  const setDetailView = ChatTabScopedStore.useScopedStore((s) => s.setDetailView)
  const showDetailView = ChatTabScopedStore.useScopedStore((s) => s.showDetailView)
  const showingDetail = detailView !== "conversation"

  const handleToolGroupExpandedChange = useCallback((groupId: string, next: boolean) => {
    setToolGroupExpanded((current) => (
      current[groupId] === next
        ? current
        : { ...current, [groupId]: next }
    ))
  }, [setToolGroupExpanded])

  const projectId = state.activeProjectId
  const projectHarness = useMemo(
    () => harnessOf(allProjectGroups(state.sidebarData).find((group) => group.groupKey === projectId)),
    [projectId, state.sidebarData],
  )
  const { showTerminalPane, showRightSidebar } = useProjectPanelVisibility(projectId)
  const editorPreset = useAppSettingsStore(selectEditorPreset)
  const editorCommandTemplate = useAppSettingsStore(selectEditorCommandTemplate)


  const resolvedKeybindings = useMemo(() => getResolvedKeybindings(state.keybindings), [state.keybindings])
  const contextWindowSnapshot = useMemo(
    () => deriveLatestContextWindowSnapshot(state.chatSnapshot?.messages ?? []),
    [state.chatSnapshot?.messages],
  )
  const sessionTotals = useMemo(
    () => computeSessionTotals(
      state.chatSnapshot?.messages ?? [],
      Object.values(state.chatSnapshot?.subagentRuns ?? {}),
    ),
    [state.chatSnapshot?.messages, state.chatSnapshot?.subagentRuns],
  )

  const turnDurationsMs = useMemo(
    () => turnDurationsFromMessages(state.messages),
    [state.messages],
  )

  const detailHeader = useMemo(() => <SessionDetailHeader />, [])
  const handleViewChanges = useCallback(() => showDetailView("changes"), [showDetailView])
  const assistantLabel = state.availableProviders.find((provider) => provider.id === state.runtime?.provider)?.label ?? null

  const runtimeTitle = state.runtime?.title
  const showEmptyState = state.messages.length === 0 && runtimeTitle !== undefined && isUntitledChat(runtimeTitle)


  const clearShowScrollTimeout = useCallback(() => {
    if (showScrollTimeoutRef.current !== null) {
      timer.clearTimeout(showScrollTimeoutRef.current)
      showScrollTimeoutRef.current = null
    }
  }, [timer])

  const onIsAtEndChange = useCallback((isAtEnd: boolean) => {
    if (isAtEndRef.current === isAtEnd) return
    isAtEndRef.current = isAtEnd
    if (isAtEnd) {
      clearShowScrollTimeout()
      setShowScrollToBottom(false)
      return
    }

    clearShowScrollTimeout()
    showScrollTimeoutRef.current = timer.setTimeout(() => {
      setShowScrollToBottom(true)
      showScrollTimeoutRef.current = null
    }, 150)
  }, [clearShowScrollTimeout, setShowScrollToBottom, timer])

  const syncIsAtEndFromList = useCallback(() => {
    const list = transcriptListRef.current
    const scrollNode = list?.getScrollableNode?.()
    const pinned = isTranscriptPinnedToEnd(list, scrollNode instanceof HTMLElement ? scrollNode : null)
    if (pinned !== null) onIsAtEndChange(pinned)
  }, [onIsAtEndChange])

  const scrollToTranscriptEnd = useCallback(async (animated = true) => {
    isAtEndRef.current = true
    clearShowScrollTimeout()
    setShowScrollToBottom(false)
    await transcriptListRef.current?.scrollToEnd?.({ animated })
  }, [clearShowScrollTimeout, setShowScrollToBottom])

  const handleChatSubmit = useCallback(async (
    content: string,
    options?: Parameters<typeof state.handleSend>[1],
  ) => {
    setDetailView("conversation")
    await scrollToTranscriptEnd(false)
    await state.handleSend(content, options)
  }, [scrollToTranscriptEnd, setDetailView, state])

  const retryContextRef = useRef({ messages: state.messages, submit: handleChatSubmit })
  useEffect(() => {
    retryContextRef.current = { messages: state.messages, submit: handleChatSubmit }
  }, [state.messages, handleChatSubmit])

  const handleRetryFailedTurn = useCallback(async (resultMessageId: string) => {
    const { messages, submit } = retryContextRef.current
    const prompt = findRetryPromptForResult(messages, resultMessageId)
    if (!prompt) return
    await submit(prompt.content, { attachments: prompt.attachments })
  }, [])


  const activeChatId = state.activeChatId
  useHeldSendReconciliation(activeChatId, state.messages, state.queuedMessages)
  const socket = state.socket

  const handleAutoContinueAccept = useCallback(async (scheduleId: string, scheduledAt: number) => {
    if (!activeChatId) return
    await surfaceCommandError(() => socket.command({ type: "autoContinue.accept", chatId: activeChatId, scheduleId, scheduledAt }))
  }, [activeChatId, socket])

  const handleAutoContinueReschedule = useCallback(async (scheduleId: string, scheduledAt: number) => {
    if (!activeChatId) return
    await surfaceCommandError(() => socket.command({ type: "autoContinue.reschedule", chatId: activeChatId, scheduleId, scheduledAt }))
  }, [activeChatId, socket])

  const handleAutoContinueResumeNow = useCallback(async (scheduleId: string) => {
    if (!activeChatId) return
    await surfaceCommandError(() => socket.command({ type: "autoContinue.resumeNow", chatId: activeChatId, scheduleId }))
  }, [activeChatId, socket])

  const handleRecreateLegacyTasks = useCallback(async () => {
    if (!activeChatId) return
    await surfaceCommandError(() => socket.command({ type: "chat.recreateLegacyTasks", chatId: activeChatId }))
  }, [activeChatId, socket])

  const handleDismissLegacyTasks = useCallback(async () => {
    if (!activeChatId) return
    await surfaceCommandError(() => socket.command({ type: "chat.dismissLegacyTasks", chatId: activeChatId }))
  }, [activeChatId, socket])

  const handleCronRemove = useCallback((jobId: string) => {
    if (!activeChatId) return
    runPendingAction(
      pendingActionKey("cron.remove", activeChatId, jobId),
      () => surfaceCommandError(() => socket.command({ type: "cron.remove", chatId: activeChatId, jobId })),
    )
  }, [activeChatId, socket])

  const handleAutoContinueCancel = useCallback(async (scheduleId: string) => {
    if (!activeChatId) return
    await surfaceCommandError(() => socket.command({ type: "autoContinue.cancel", chatId: activeChatId, scheduleId }))
  }, [activeChatId, socket])


  const sendTunnelAccept = useCallback(async (tunnelId: string): Promise<void> => {
    if (!activeChatId) return
    await withCommandFeedback(() => socket.command({ type: "tunnel.accept", chatId: activeChatId, tunnelId }))
  }, [activeChatId, socket])

  const sendTunnelStop = useCallback(async (tunnelId: string): Promise<void> => {
    if (!activeChatId) return
    await withCommandFeedback(() => socket.command({ type: "tunnel.stop", chatId: activeChatId, tunnelId }))
  }, [activeChatId, socket])

  const sendTunnelRetry = useCallback(async (tunnelId: string): Promise<void> => {
    if (!activeChatId) return
    await withCommandFeedback(() => socket.command({ type: "tunnel.retry", chatId: activeChatId, tunnelId }))
  }, [activeChatId, socket])


  const handleCancelSubagentRun = useCallback(async (chatId: string, runId: string) => {
    await surfaceCommandError(() => socket.command({ type: "chat.cancelSubagentRun", chatId, runId }))
  }, [socket])

  const workflowRuns = useWorkflowsStore(useShallow(selectRuns(activeChatId ?? "")))

  const handleGetWorkflowRunDetail = useCallback(async (runId: string): Promise<WorkflowRun | null> => {
    if (!activeChatId) return null
    return socket.command({ type: "workflows.getRun", chatId: activeChatId, runId })
  }, [activeChatId, socket])

  const handleGetSubagentTranscript = useCallback(async (agentId: string): Promise<TranscriptEntry[]> => {
    if (!activeChatId) return []
    return socket.command({ type: "subagents.getRun", chatId: activeChatId, agentId })
  }, [activeChatId, socket])

  const handleGetSubagentRunEntries = useMemo(() => subagentRunEntriesLoader(socket), [socket])

  const transcriptActionsValue = useMemo<TranscriptActionsContextValue>(() => ({
    onAskUserQuestionSubmit: state.handleAskUserQuestion,
    onExitPlanModeConfirm: state.handleExitPlanMode,
    onToolRequestAnswer: state.handleToolRequestAnswer,
    onAutoContinueAccept: handleAutoContinueAccept,
    onAutoContinueReschedule: handleAutoContinueReschedule,
    onAutoContinueResumeNow: handleAutoContinueResumeNow,
    onRecreateLegacyTasks: handleRecreateLegacyTasks,
    onDismissLegacyTasks: handleDismissLegacyTasks,
    onAutoContinueCancel: handleAutoContinueCancel,
    onRetryFailedTurn: handleRetryFailedTurn,
    onViewChanges: handleViewChanges,
    onCronRemove: handleCronRemove,
    schedules: state.chatSnapshot?.schedules ?? EMPTY_SCHEDULES,
    cronJobs: state.chatSnapshot?.cronJobs ?? EMPTY_CRON_JOBS,
    chatId: state.activeChatId ?? undefined,
    onToolGroupExpandedChange: handleToolGroupExpandedChange,
    onSubagentAskUserQuestionSubmit: state.handleSubagentAskUserQuestion,
    onSubagentExitPlanModeSubmit: state.handleSubagentExitPlanMode,
    subagentRuns: state.chatSnapshot?.subagentRuns ?? EMPTY_SUBAGENT_RUNS,
    editorPreset,
    editorCommandTemplate,
    onCancelSubagentRun: handleCancelSubagentRun,
    getSubagentTranscript: handleGetSubagentTranscript,
    getSubagentRunEntries: handleGetSubagentRunEntries,
    platform: state.localProjects?.machine.platform ?? "darwin",
    tunnels: state.chatSnapshot?.tunnels,
    liveTunnelId: state.chatSnapshot?.liveTunnelId,
    onTunnelAccept: sendTunnelAccept,
    onTunnelStop: sendTunnelStop,
    onTunnelRetry: sendTunnelRetry,
    queuedMessages: state.queuedMessages,
    runtimeStatus: state.runtimeStatus,
    isDraining: state.isDraining,
    commandError: state.commandError,
    onStopDraining: state.handleStopDraining,
    onSteerQueuedMessage: state.handleSteerQueuedMessage,
    onRemoveQueuedMessage: state.handleRemoveQueuedMessage,
    loopProgress: state.chatSnapshot?.loopProgress,
    workflowRuns: workflowRuns.length > 0 ? workflowRuns : undefined,
    backgroundTasks: state.runtime?.backgroundTasks,
    getWorkflowRunDetail: handleGetWorkflowRunDetail,
    localPath: state.runtime?.localPath,
    latestToolIds: state.latestToolIds,
    isProcessing: state.isProcessing,
  }), [
    state.handleAskUserQuestion,
    state.handleExitPlanMode,
    state.handleToolRequestAnswer,
    handleAutoContinueAccept,
    handleAutoContinueReschedule,
    handleAutoContinueResumeNow,
    handleRecreateLegacyTasks,
    handleDismissLegacyTasks,
    handleAutoContinueCancel,
    handleRetryFailedTurn,
    handleViewChanges,
    handleCronRemove,
    state.chatSnapshot?.schedules,
    state.chatSnapshot?.cronJobs,
    state.activeChatId,
    handleToolGroupExpandedChange,
    state.handleSubagentAskUserQuestion,
    state.handleSubagentExitPlanMode,
    state.chatSnapshot?.subagentRuns,
    editorPreset,
    editorCommandTemplate,
    handleCancelSubagentRun,
    handleGetSubagentTranscript,
    handleGetSubagentRunEntries,
    state.localProjects?.machine.platform,
    state.chatSnapshot?.tunnels,
    state.chatSnapshot?.liveTunnelId,
    sendTunnelAccept,
    sendTunnelStop,
    sendTunnelRetry,
    state.queuedMessages,
    state.runtimeStatus,
    state.isDraining,
    state.commandError,
    state.handleStopDraining,
    state.handleSteerQueuedMessage,
    state.handleRemoveQueuedMessage,
    state.chatSnapshot?.loopProgress,
    workflowRuns,
    state.runtime?.backgroundTasks,
    handleGetWorkflowRunDetail,
    state.runtime?.localPath,
    state.latestToolIds,
    state.isProcessing,
  ])


  const mutedChatIds = useKannaStateStore((s) => s.pushConfig?.preferences.mutedChatIds ?? EMPTY_MUTED_CHAT_IDS)
  const isSilent = state.activeChatId != null && mutedChatIds.includes(state.activeChatId)
  const composePending = usePendingAction(COMPOSE_CHAT_KEY)
  const silentPending = usePendingAction(pendingActionKey("push.setChatMute", state.activeChatId ?? ""))
  const handleToggleSilent = useCallback(() => {
    if (!activeChatId) return
    runPendingAction(
      pendingActionKey("push.setChatMute", activeChatId),
      () => surfaceCommandError(() => socket.command({ type: "push.setChatMute", chatId: activeChatId, muted: !isSilent })),
    )
  }, [activeChatId, socket, isSilent])

  const openExternalPending = usePendingAction(projectOpenExternalKey(projectId))
  const rightSidebarPending = usePendingAction(gitInitializeKey(projectId))
  const stateHandleOpenExternal = state.handleOpenExternal
  const handleOpenExternal = useCallback((action: OpenExternalAction, editor?: EditorOpenSettings) => {
    runPendingAction(projectOpenExternalKey(projectId), () => stateHandleOpenExternal(action, editor))
  }, [projectId, stateHandleOpenExternal])

  const stateHandleCancel = state.handleCancel
  const handleCancel = useCallback(() => {
    runPendingAction(pendingActionKey("chat.cancel", activeChatId ?? ""), () => stateHandleCancel())
  }, [activeChatId, stateHandleCancel])

  const handleScrollToBottom = useCallback(() => {
    runDetached("transcript.scrollToEnd", scrollToTranscriptEnd(true))
  }, [scrollToTranscriptEnd])

  const requestJump = useTranscriptJumpStore((store) => store.requestJump)
  const paneId = useChatTabPaneId()
  const handleOpenRequest = useCallback(() => {
    const chatId = state.activeChatId
    const requestId = pendingDecisionMessageId(state.messages, state.latestToolIds)
    if (chatId === null || requestId === null) {
      showDetailView("conversation")
      runDetached("transcript.scrollToEnd", scrollToTranscriptEnd(false))
      return
    }
    setDetailView("conversation")
    requestJump({ chatId, paneId }, requestId, `${chatId}\nwaiting-request`)
  }, [paneId, requestJump, scrollToTranscriptEnd, setDetailView, showDetailView, state.activeChatId, state.latestToolIds, state.messages])


  const shareShares = useShareStore((s) => s.listForChat(state.activeChatId ?? ""))
  const addShare = useShareStore((s) => s.addShare)
  const removeShare = useShareStore((s) => s.removeShare)

  const handleShareMint = useCallback(async (chatId: string): Promise<void> => {
    const reply = await state.socket.command({
      type: "share.mint",
      payload: { chatId },
    })
    if (!reply.ok) throw new Error(describeShareFailure(reply.error))
    addShare(chatId, reply.data.summary)
  }, [addShare, state.socket])

  const handleShareRevoke = useCallback(async (tokenId: string): Promise<void> => {
    if (!activeChatId) return
    const reply = await socket.command({
      type: "share.revoke",
      payload: { tokenId },
    })
    if (!reply.ok) throw new Error(describeShareFailure(reply.error))
    removeShare(activeChatId, tokenId)
  }, [removeShare, activeChatId, socket])


  useStickyChatFocus({
    rootRef: chatCardRef,
    fallbackRef: chatInputElementRef,
    enabled: state.hasSelectedProject && isFocused,
    canCancel: state.canCancel,
  })

  usePushFocus({ socket: state.socket, activeChatId: state.activeChatId })
  useComposerFocusRequest({ chatId: state.activeChatId, isFocused, chatInputRef, timer })

  const enqueueDroppedFiles = useCallback((files: File[]) => {
    if (!state.hasSelectedProject || files.length === 0) return
    chatInputRef.current?.enqueueFiles(files)
  }, [state.hasSelectedProject])

  const {
    isPageFileDragActive,
    handleTranscriptDragEnter,
    handleTranscriptDragOver,
    handleTranscriptDragLeave,
    handleTranscriptDrop,
  } = usePageFileDrop({
    hasSelectedProject: state.hasSelectedProject,
    onFilesDropped: enqueueDroppedFiles,
  })

  const { typedEmptyStateText, isEmptyStateTypingComplete } = useEmptyStateTyping(showEmptyState, state.activeChatId, timer)


  useEffect(() => {
    return () => clearShowScrollTimeout()
  }, [clearShowScrollTimeout])

  useEffect(() => {
    isAtEndRef.current = true
    clearShowScrollTimeout()
    setShowScrollToBottom(false)
    setDetailView("conversation")
  }, [clearShowScrollTimeout, setDetailView, setShowScrollToBottom, state.activeChatId])

  useEffect(() => {
    const frameId = timer.requestAnimationFrame(() => {
      syncIsAtEndFromList()
    })
    const timeoutId = timer.setTimeout(() => {
      syncIsAtEndFromList()
    }, PANEL_TOGGLE_SETTLE_MS)

    return () => {
      timer.cancelAnimationFrame(frameId)
      timer.clearTimeout(timeoutId)
    }
  }, [showTerminalPane, syncIsAtEndFromList, timer])

  useEffect(() => {
    return dom.addWindowListener("resize", () => {
      syncIsAtEndFromList()
    })
  }, [dom, syncIsAtEndFromList])



  return (
    <Card
      ref={chatCardRef}
      className="bg-background h-full flex flex-col overflow-y-auto overscroll-y-contain border-0 rounded-none relative"
      onDragEnter={handleTranscriptDragEnter}
      onDragOver={handleTranscriptDragOver}
      onDragLeave={handleTranscriptDragLeave}
      onDrop={handleTranscriptDrop}
    >
      <div className={`flex max-h-full min-h-0 shrink-0 flex-col ${showEmptyState || isPageFileDragActive ? "flex-1" : ""}`}>
      <CardContent className={`flex min-h-0 flex-col overflow-hidden p-0 relative ${showEmptyState || isPageFileDragActive ? "flex-1" : "flex-initial"}`}>
        <ChatNavbar
          turnDurationsMs={turnDurationsMs}
          onNewChat={state.handleCompose}
          localPath={state.navbarLocalPath}
          embeddedTerminalVisible={showTerminalPane}
          onToggleEmbeddedTerminal={projectId ? onToggleEmbeddedTerminal : undefined}
          rightSidebarVisible={showRightSidebar}
          onToggleRightSidebar={projectId ? onToggleRightSidebar : undefined}
          rightSidebarPending={rightSidebarPending}
          onOpenExternal={handleOpenExternal}
          openExternalPending={openExternalPending}
          terminalShortcut={resolvedKeybindings.bindings.toggleEmbeddedTerminal}
          rightSidebarShortcut={resolvedKeybindings.bindings.toggleRightSidebar}
          branchName={state.chatDiffSnapshot?.branchName}
          homeDir={state.localProjects?.machine.homeDir}
          hasGitRepo={state.chatDiffSnapshot?.status !== "no_repo"}
          gitStatus={state.chatDiffSnapshot?.status}
          timings={state.runtime?.timings}
          status={state.runtime?.status}
          currentChatId={state.activeChatId ?? undefined}
          shareShares={shareShares}
          onShareMint={handleShareMint}
          onShareRevoke={handleShareRevoke}
          newChatPending={composePending}
          silent={isSilent}
          silentPending={silentPending}
          onToggleSilent={handleToggleSilent}
        />
        <TranscriptActionsProvider value={transcriptActionsValue}>
          <div className={showingDetail ? "invisible absolute inset-0 flex flex-col" : "contents"} inert={showingDetail} aria-hidden={showingDetail || undefined}>
          <ChatTranscriptViewport
            activeChatId={state.activeChatId}
            isShown={isShown}
            listRef={transcriptListRef}
            messages={state.messages}
            isHistoryLoading={state.isHistoryLoading}
            hasOlderHistory={state.hasOlderHistory}
            loadOlderHistory={state.loadOlderHistory}
            onOpenLocalLink={state.handleOpenLocalLink}
            onIsAtEndChange={onIsAtEndChange}
            typedEmptyStateText={typedEmptyStateText}
            isEmptyStateTypingComplete={isEmptyStateTypingComplete}
            isPageFileDragActive={isPageFileDragActive}
            showEmptyState={showEmptyState}
            detailHeader={detailHeader}
            assistantLabel={assistantLabel}
          />
          </div>
          {showingDetail ? (
            <div className="min-h-0 flex-initial overflow-y-auto">
              <div className={TRANSCRIPT_COLUMN_CLASS} style={{ paddingTop: `${CHAT_NAVBAR_OFFSET_PX}px` }}>
                {detailHeader}
                {detailView === "changes" ? <SessionChanges onOpenRequest={handleOpenRequest} /> : <SessionActivity onOpenRequest={handleOpenRequest} />}
              </div>
            </div>
          ) : null}
        </TranscriptActionsProvider>
      </CardContent>

      <div className="relative z-20 shrink-0 bg-background">
          <ChatInput
            ref={chatInputRef}
            inputElementRef={chatInputElementRef}
            key={state.activeChatId ?? "new-chat"}
            autoFocus={isFocused}
            onSubmit={handleChatSubmit}
            onCancel={handleCancel}
            disabled={!state.hasSelectedProject}
            canCancel={state.canCancel}
            chatId={state.activeChatId}
            projectId={projectId}
            harness={projectHarness}
            activeProvider={state.runtime?.provider ?? null}
            availableProviders={state.availableProviders}
            contextWindowSnapshot={contextWindowSnapshot}
            sessionTotals={sessionTotals}
            previousPrompt={state.previousPrompt}
            hasUnpausedCronJob={(state.chatSnapshot?.cronJobs ?? EMPTY_CRON_JOBS).some((j) => !j.paused)}
            onScrollToLatest={showScrollToBottom && !showingDetail && state.messages.length > 0 ? handleScrollToBottom : null}
          />
      </div>
      </div>
      <div aria-hidden className="h-8 shrink-0" />
    </Card>
  )
}
