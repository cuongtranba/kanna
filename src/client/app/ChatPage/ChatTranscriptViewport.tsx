import { LegendList, type LegendListComponent, type LegendListRef } from "@legendapp/list/react"
import { useTranscriptJump } from "#client/app/ChatPage/useTranscriptJump.ts"
import { useChatTabPaneId } from "#client/app/ChatPage/ChatTabRoot.tsx"
import { useTranscriptSelectionMemory } from "#client/app/ChatPage/useTranscriptSelectionMemory.ts"
import { memo, useCallback, useEffect, useMemo, useRef } from "react"
import { useChatPageStore } from "#client/stores/chatPageStore.ts"
import { ChatTabScopedStore } from "#client/stores/chatTabScopedStore.ts"
import { Bot, Flower, MessageCircleQuestion, Upload } from "lucide-react"
import { AnimatedShinyText } from "#client/components/ui/animated-shiny-text.tsx"
import { DrainingIndicator } from "#client/components/messages/DrainingIndicator.tsx"
import { QueuedUserMessage } from "#client/components/messages/QueuedUserMessage.tsx"
import { OpenLocalLinkProvider, type OpenLocalLinkTarget } from "#client/components/messages/shared.tsx"
import { SubagentTranscriptFetchProvider } from "#client/components/messages/subagent-fetch-context.tsx"
import { SubagentRunEntriesProvider } from "#client/components/messages/subagent-run-entries-context.tsx"
import { LiveTurnIndicator } from "#client/components/messages/LiveTurnIndicator.tsx"
import { ProcessingMessage } from "#client/components/messages/ProcessingMessage.tsx"
import { ContextMenu, ContextMenuTrigger } from "#client/components/ui/context-menu.tsx"
import { OpenExternalContextMenuContent } from "#client/components/open-external-menu.tsx"
import { shouldOpenLocalFileLinkInEditor } from "#client/lib/pathUtils.ts"
import {
  buildResolvedTranscriptRows,
  type ResolvedTranscriptRow,
  useStableResolvedRows,
} from "#client/app/KannaTranscript.tsx"
import { useTranscriptActions } from "#client/app/transcriptActionsContext.tsx"
import type { LatestToolIds } from "#client/app/derived.ts"
import { CronJobsSection } from "#client/app/CronJobsSection.tsx"
import { buildTranscriptGapClassMap, transcriptRowTone, type TranscriptRowTone } from "#client/app/transcriptSpacing.ts"
import type { KannaState } from "#client/app/useKannaState.ts"
import type { SubagentRunSummary, HydratedToolCall } from "#shared/types.ts"
import { SubagentMessage } from "#client/components/messages/SubagentMessage.tsx"
import { SubagentPendingToolCard } from "#client/components/messages/SubagentPendingToolCard.tsx"
import { AskUserQuestionMessage } from "#client/components/messages/AskUserQuestionMessage.tsx"
import { TranscriptRenderOptionsProvider } from "#client/components/messages/render-context.tsx"
import { GenUIHostProvider } from "#client/components/genui/host.tsx"
import { useChatGenUIHost } from "#client/components/genui/useChatGenUIHost.ts"
import { renderChatLinks } from "#client/components/messages/renderChatLinks.tsx"
import React from "react"
import { CloudflareTunnelCard } from "#client/components/chat-ui/CloudflareTunnelCard.tsx"
import { cn } from "#client/lib/utils.ts"
import {
  CHAT_NAVBAR_OFFSET_PX,
  EMPTY_STATE_TEXT,
  isTranscriptPinnedToEnd,
  scrollTranscriptListToEnd,
  TRANSCRIPT_COLUMN_CLASS,
  TRANSCRIPT_TOUCH_HOLD_LIMIT_PX,
} from "#client/app/ChatPage/transcriptViewport.ts"
import { runDetached } from "#client/lib/runDetached.ts"
import { MAX_FILES_PER_DROP } from "#client/lib/composerLimits.ts"
import { pendingActionKey, runPendingAction } from "#client/stores/pendingActionsStore.ts"
import { WorkflowsSectionWithDetail } from "#client/app/WorkflowsSection.tsx"
import { domAdapter } from "#client/adapters/dom.adapter.ts"
import { timerAdapter } from "#client/adapters/timer.adapter.ts"
import type { DomPort } from "#client/ports/domPort.ts"
import type { TimerPort } from "#client/ports/timerPort.ts"
import { hasLoopProgressContent, LoopProgressSection } from "#client/app/LoopProgressSection.tsx"
import { BackgroundTasksSection } from "#client/app/BackgroundTasksSection.tsx"
import { PluginsFooterSlot } from "#client/app/PluginsFooterSlot.tsx"
import { useArrivingRows } from "#client/app/ChatPage/useArrivingRows.ts"
import { TranscriptRowFrame, delegateRunIdOf } from "#client/app/ChatPage/TranscriptRowFrame.tsx"
import { installTouchScrollGuard } from "#client/app/ChatPage/touchScrollGuard.ts"
import {
  extractDelegateCalls,
  matchRunsToDelegateCalls,
} from "#client/app/subagent-run-placement.ts"

export interface ChatTranscriptViewportPorts {
  dom?: DomPort
  timer?: TimerPort
  list?: LegendListComponent
}

export type PendingQuestionRun = SubagentRunSummary & {
  pendingTool: NonNullable<SubagentRunSummary["pendingTool"]>
}

export type PendingMainQuestion = Extract<HydratedToolCall, { toolKind: "ask_user_question" }>

interface ScrollEventLike {
  readonly currentTarget?: EventTarget | null
  readonly nativeEvent?: object
}

const FOOTER_SURFACE_OPTIONS = { askUserQuestionSurface: "footer" } as const
const INLINE_SURFACE_OPTIONS = { askUserQuestionSurface: "inline" } as const

export function selectPendingMainQuestion(
  messages: readonly KannaState["messages"][number][],
  latestToolIds: Pick<LatestToolIds, "askUserQuestion">,
): PendingMainQuestion | null {
  const id = latestToolIds.askUserQuestion
  if (!id) return null
  for (let index = messages.length - 1; index >= 0; index -= 1) {
    const message = messages[index]
    if (message.id !== id) continue
    if (message.kind !== "tool" || message.toolKind !== "ask_user_question") return null
    return message.result ? null : message
  }
  return null
}

export function collectPendingQuestionRuns(
  subagentRuns: Record<string, SubagentRunSummary> | undefined,
): PendingQuestionRun[] {
  const pending = Object.values(subagentRuns ?? {}).filter(
    (run): run is PendingQuestionRun => run.pendingTool !== null,
  )
  pending.sort(
    (a, b) =>
      a.pendingTool.requestedAt - b.pendingTool.requestedAt || a.runId.localeCompare(b.runId),
  )
  return pending
}

const TRANSCRIPT_END_SPACING = { paddingBottom: 14 }

interface ChatTranscriptViewportProps {
  activeChatId: string | null
  isShown: boolean
  listRef: React.RefObject<LegendListRef | null>
  messages: KannaState["messages"]
  isHistoryLoading: boolean
  hasOlderHistory: boolean
  loadOlderHistory: () => Promise<void>
  onIsAtEndChange: (isAtEnd: boolean) => void
  typedEmptyStateText: string
  isEmptyStateTypingComplete: boolean
  isPageFileDragActive: boolean
  showEmptyState: boolean
  onOpenLocalLink: KannaState["handleOpenLocalLink"]
  headerOffsetPx?: number
  detailHeader?: React.ReactNode
  assistantLabel?: string | null
  ports?: ChatTranscriptViewportPorts
}

export function collectTurnStartRowIds(rows: readonly ResolvedTranscriptRow[]): ReadonlyMap<string, boolean> {
  const underChromeById = new Map<string, boolean>()
  let afterPrompt = false
  let previousTone: TranscriptRowTone | null = null
  for (const row of rows) {
    const tone = transcriptRowTone(row)
    const above = previousTone
    previousTone = tone
    if (tone === "user") {
      afterPrompt = true
      continue
    }
    if (!afterPrompt || tone === "chrome") continue
    underChromeById.set(row.id, above === "chrome")
    afterPrompt = false
  }
  return underChromeById
}

export const ChatTranscriptViewport = memo(({
  activeChatId,
  isShown,
  listRef,
  messages,
  isHistoryLoading,
  hasOlderHistory,
  loadOlderHistory,
  onIsAtEndChange,
  typedEmptyStateText,
  isEmptyStateTypingComplete,
  isPageFileDragActive,
  showEmptyState,
  onOpenLocalLink,
  headerOffsetPx = CHAT_NAVBAR_OFFSET_PX,
  detailHeader = null,
  assistantLabel = null,
  ports,
}: ChatTranscriptViewportProps) => {
  const {
    localPath,
    latestToolIds,
    isProcessing,
    queuedMessages,
    runtimeStatus,
    isDraining,
    commandError,
    onStopDraining,
    onSteerQueuedMessage,
    onRemoveQueuedMessage,
    onAskUserQuestionSubmit,
    onSubagentAskUserQuestionSubmit,
    onSubagentExitPlanModeSubmit,
    schedules,
    cronJobs,
    onAutoContinueResumeNow,
    onRecreateLegacyTasks,
    onDismissLegacyTasks,
    tunnels,
    liveTunnelId,
    onTunnelAccept,
    onTunnelStop,
    onTunnelRetry,
    subagentRuns,
    onCancelSubagentRun,
    loopProgress,
    workflowRuns,
    backgroundTasks,
    getWorkflowRunDetail,
    getSubagentTranscript,
    getSubagentRunEntries,
    onViewChanges,
    editorPreset,
    editorCommandTemplate,
    platform,
    onToolGroupExpandedChange,
  } = useTranscriptActions()

  const dom = ports?.dom ?? domAdapter
  const timer = ports?.timer ?? timerAdapter
  const TranscriptList = ports?.list ?? LegendList
  const genuiHost = useChatGenUIHost(activeChatId, localPath ?? null)
  const previousRowCountRef = useRef(0)
  const localLinkMenuTriggerRef = useRef<HTMLSpanElement | null>(null)
  const toolGroupExpanded = ChatTabScopedStore.useScopedStore((s) => s.toolGroupExpanded)
  const resetToolGroupExpanded = ChatTabScopedStore.useScopedStore((s) => s.resetToolGroupExpanded)
  const localLinkMenuTarget = useChatPageStore((s) => s.localLinkMenuTarget)
  const setLocalLinkMenuTarget = useChatPageStore((s) => s.setLocalLinkMenuTarget)
  const setLocalLinkMenuOpen = useChatPageStore((s) => s.setLocalLinkMenuOpen)
  const isMac = platform === "darwin"

  const rawRows = useMemo(() => buildResolvedTranscriptRows(messages, {
    isLoading: isProcessing,
    localPath: localPath ?? undefined,
    latestToolIds,
  }), [isProcessing, latestToolIds, localPath, messages])
  const resolvedRows = useStableResolvedRows(rawRows)
  const gapClassByRowId = useMemo(() => buildTranscriptGapClassMap(resolvedRows), [resolvedRows])
  const turnStartRowIds = useMemo(() => collectTurnStartRowIds(resolvedRows), [resolvedRows])
  const expandToolGroup = useCallback((groupId: string) => onToolGroupExpandedChange(groupId, true), [onToolGroupExpandedChange])
  const paneId = useChatTabPaneId()
  useTranscriptJump(activeChatId, paneId, resolvedRows, listRef, timer, expandToolGroup)
  useTranscriptSelectionMemory(isShown ? activeChatId : null, resolvedRows, listRef, dom, timer)

  useEffect(() => {
    resetToolGroupExpanded()
  }, [activeChatId, resetToolGroupExpanded])

  useEffect(() => {
    const previousRowCount = previousRowCountRef.current
    previousRowCountRef.current = resolvedRows.length

    if (previousRowCount > 0 || resolvedRows.length === 0) {
      return
    }

    onIsAtEndChange(true)
    const frameId = timer.requestAnimationFrame(() => {
      scrollTranscriptListToEnd(listRef.current, false)
    })
    return () => timer.cancelAnimationFrame(frameId)
  }, [listRef, onIsAtEndChange, resolvedRows.length, timer])

  const { runsByDelegateToolId, childrenByParentRunId } = useMemo(() => {
    const delegateCalls = extractDelegateCalls(messages)
    const topLevelRuns = Object.values(subagentRuns).filter((r) => r.parentRunId === null)
    const { matched } = matchRunsToDelegateCalls(delegateCalls, topLevelRuns)

    const byParent = new Map<string, SubagentRunSummary[]>()
    for (const run of Object.values(subagentRuns)) {
      if (run.parentRunId === null) continue
      const list = byParent.get(run.parentRunId) ?? []
      list.push(run)
      byParent.set(run.parentRunId, list)
    }
    const cmp = (a: SubagentRunSummary, b: SubagentRunSummary) =>
      a.startedAt - b.startedAt || a.runId.localeCompare(b.runId)
    for (const list of byParent.values()) list.sort(cmp)

    return { runsByDelegateToolId: matched, childrenByParentRunId: byParent }
  }, [messages, subagentRuns])

  const pendingQuestionRuns = useMemo(() => collectPendingQuestionRuns(subagentRuns), [subagentRuns])
  const pendingMainQuestion = useMemo(
    () => selectPendingMainQuestion(messages, latestToolIds),
    [messages, latestToolIds],
  )

  const renderRunTree = useMemo(
    () =>
      function renderRun(run: SubagentRunSummary, depth: number): React.ReactNode {
        const children = childrenByParentRunId.get(run.runId) ?? []
        return (
          <React.Fragment key={run.runId}>
            <SubagentMessage
              run={run}
              indentDepth={depth}
              localPath={localPath ?? ""}
              onSubagentAskUserQuestionSubmit={onSubagentAskUserQuestionSubmit}
              onSubagentExitPlanModeSubmit={onSubagentExitPlanModeSubmit}
              onCancelSubagentRun={onCancelSubagentRun}
              suppressPendingTool
            />
            {children.map((child) => renderRun(child, depth + 1))}
          </React.Fragment>
        )
      },
    [childrenByParentRunId, localPath, onSubagentAskUserQuestionSubmit, onSubagentExitPlanModeSubmit, onCancelSubagentRun],
  )

  const handleScroll = useCallback((event?: ScrollEventLike) => {
    const target = event?.currentTarget instanceof HTMLElement
      ? event.currentTarget
      : listRef.current?.getScrollableNode?.()
    const pinned = isTranscriptPinnedToEnd(listRef.current, target instanceof HTMLElement ? target : null)
    if (pinned !== null) onIsAtEndChange(pinned)
  }, [listRef, onIsAtEndChange])

  useEffect(() => {
    let cleanup: (() => void) | undefined
    const frameId = timer.requestAnimationFrame(() => {
      const scrollNode = listRef.current?.getScrollableNode?.()
      if (!(scrollNode instanceof HTMLElement)) {
        return
      }

      const handleNativeScroll = () => {
        handleScroll({ currentTarget: scrollNode })
      }

      scrollNode.addEventListener("scroll", handleNativeScroll, { passive: true })
      handleNativeScroll()
      cleanup = () => {
        scrollNode.removeEventListener("scroll", handleNativeScroll)
      }
    })

    return () => {
      timer.cancelAnimationFrame(frameId)
      cleanup?.()
    }
  }, [activeChatId, handleScroll, listRef, resolvedRows.length, timer])

  useEffect(() => {
    let cleanup: (() => void) | undefined
    const frameId = timer.requestAnimationFrame(() => {
      const scrollNode = listRef.current?.getScrollableNode?.()
      if (!(scrollNode instanceof HTMLElement)) return

      cleanup = installTouchScrollGuard(scrollNode, timer, TRANSCRIPT_TOUCH_HOLD_LIMIT_PX)
    })

    return () => {
      timer.cancelAnimationFrame(frameId)
      cleanup?.()
    }
  }, [activeChatId, listRef, timer])

  const handleStartReached = useCallback(() => {
    if (isHistoryLoading || !hasOlderHistory) {
      return
    }
    runDetached("transcript.loadOlderHistory", loadOlderHistory())
  }, [hasOlderHistory, isHistoryLoading, loadOlderHistory])

  const handleOpenLocalLinkClick = useCallback((target: OpenLocalLinkTarget) => {
    if (target.trigger !== "contextmenu") {
      const action = shouldOpenLocalFileLinkInEditor(target.path) ? "open_editor" : "open_default"
      runPendingAction(pendingActionKey("system.openExternal", target.path), () => onOpenLocalLink(target, action))
      return
    }

    setLocalLinkMenuTarget(target)
    timer.requestAnimationFrame(() => {
      const trigger = localLinkMenuTriggerRef.current
      if (!trigger) return
      const clientX = target.clientX ?? dom.getInnerWidth() / 2
      const clientY = target.clientY ?? dom.getInnerHeight() / 2
      dom.dispatchContextMenuEvent(trigger, clientX, clientY)
    })
  }, [dom, onOpenLocalLink, setLocalLinkMenuTarget, timer])

  const arrivingRows = useArrivingRows(resolvedRows, activeChatId)

  const renderItem = useCallback(({ item }: { item: ResolvedTranscriptRow }) => {
    const delegateToolId = delegateRunIdOf(item)
    const run = delegateToolId != null ? runsByDelegateToolId.get(delegateToolId) : null
    return (
      <TranscriptRowFrame
        row={item}
        gapClass={gapClassByRowId.get(item.id) ?? "pb-4"}
        arriveIndex={arrivingRows.indexOf(item.id)}
        toolGroupExpanded={toolGroupExpanded[item.id] ?? false}
        runTree={run ? renderRunTree(run, 0) : null}
        authorLabel={assistantLabel !== null && turnStartRowIds.has(item.id) ? assistantLabel : null}
        authorUnderChrome={turnStartRowIds.get(item.id) ?? false}
      />
    )
  }, [toolGroupExpanded, runsByDelegateToolId, renderRunTree, gapClassByRowId, arrivingRows, assistantLabel, turnStartRowIds])

  const listScrollStyle = useMemo(() => ({ scrollPaddingTop: headerOffsetPx }), [headerOffsetPx])

  const extraData = useMemo(
    () => ({ toolGroupExpanded, schedules, tunnels, liveTunnelId }),
    [toolGroupExpanded, schedules, tunnels, liveTunnelId],
  )

  const listHeader = (
    <div className={cn("relative", TRANSCRIPT_COLUMN_CLASS)} style={{ paddingTop: `${headerOffsetPx}px` }}>
      {detailHeader}
      {isHistoryLoading ? (
        <div role="status" className="pointer-events-none absolute inset-x-0 top-full z-10 flex justify-center pt-2">
          <span className="text-sm translate-y-[-0.5px]">
            <AnimatedShinyText animate>Loading more messages...</AnimatedShinyText>
          </span>
        </div>
      ) : null}
    </div>
  )

  const liveTunnelRecord = liveTunnelId && tunnels ? tunnels[liveTunnelId] : undefined

  const listFooter = (
    <div className={cn(TRANSCRIPT_COLUMN_CLASS, "pt-4 empty:hidden")}>
      <PluginsFooterSlot />
      {loopProgress && hasLoopProgressContent(loopProgress) ? (
        <div className="pb-4">
          <LoopProgressSection
            loopProgress={loopProgress}
            onResume={onAutoContinueResumeNow}
            onRecreateLegacyTasks={onRecreateLegacyTasks}
            onDismissLegacyTasks={onDismissLegacyTasks}
          />
        </div>
      ) : null}
      {activeChatId && cronJobs.length > 0 ? (
        <div className="pb-4">
          <CronJobsSection jobs={cronJobs} chatId={activeChatId} />
        </div>
      ) : null}
      {workflowRuns && workflowRuns.length > 0 && getWorkflowRunDetail ? (
        <div className="pb-4">
          <WorkflowsSectionWithDetail
            runs={workflowRuns}
            getRunDetail={getWorkflowRunDetail}
          />
        </div>
      ) : null}
      {liveTunnelRecord && onTunnelAccept && onTunnelStop && onTunnelRetry && (
        <div className="pb-4">
          <CloudflareTunnelCard
            record={liveTunnelRecord}
            onAccept={onTunnelAccept}
            onStop={onTunnelStop}
            onRetry={onTunnelRetry}
            onDismiss={onTunnelStop}
          />
        </div>
      )}
      {activeChatId && backgroundTasks && backgroundTasks.length > 0 ? (
        <div className="pb-4">
          <BackgroundTasksSection chatId={activeChatId} tasks={backgroundTasks} />
        </div>
      ) : null}
      {isProcessing && runtimeStatus !== "waiting_for_user" ? (
        <>
          <LiveTurnIndicator chatId={activeChatId} />
          <ProcessingMessage status={runtimeStatus ?? undefined} changedFiles={latestToolIds.openTurnChangedFiles} onViewChanges={onViewChanges} />
        </>
      ) : null}
      {queuedMessages.map((message) => (
        <QueuedUserMessage
          key={message.id}
          message={message}
          onRemove={() => onRemoveQueuedMessage(message.id)}
          onSendNow={() => onSteerQueuedMessage(message.id)}
        />
      ))}
      {!isProcessing && isDraining ? (
        <DrainingIndicator chatId={activeChatId} onStop={onStopDraining} />
      ) : null}
      {commandError ? (
        <div className="rounded-xl border border-destructive/20 bg-destructive/5 px-4 py-3 text-sm text-destructive whitespace-pre-wrap">
          {renderChatLinks(commandError)}
        </div>
      ) : null}
      {pendingMainQuestion ? (
        <div className="mb-3" data-testid={`main-pending-footer:${pendingMainQuestion.toolId}`}>
          <div className="mb-1.5 flex items-center gap-2 text-xs font-medium text-muted-foreground">
            <MessageCircleQuestion className="h-3.5 w-3.5 shrink-0" />
            <span><span className="text-foreground">Claude</span> needs your input</span>
          </div>
          <TranscriptRenderOptionsProvider value={INLINE_SURFACE_OPTIONS}>
            <AskUserQuestionMessage
              message={pendingMainQuestion}
              onSubmit={onAskUserQuestionSubmit}
              isLatest
            />
          </TranscriptRenderOptionsProvider>
        </div>
      ) : null}
      {pendingQuestionRuns.length > 0 && onSubagentAskUserQuestionSubmit && onSubagentExitPlanModeSubmit
        ? pendingQuestionRuns.map((run) => (
            <div
              key={run.runId}
              data-testid={`subagent-pending-footer:${run.runId}`}
              className="mb-3"
            >
              <div className="mb-1.5 flex items-center gap-2 text-xs font-medium text-muted-foreground">
                <Bot className="h-3.5 w-3.5 shrink-0" />
                <span>
                  <span className="text-foreground">{run.subagentName}</span> needs your input
                </span>
              </div>
              <SubagentPendingToolCard
                pendingTool={run.pendingTool}
                onAskUserQuestionSubmit={(toolUseId, questions, answers) =>
                  onSubagentAskUserQuestionSubmit(run.runId, toolUseId, questions, answers)
                }
                onExitPlanModeSubmit={(toolUseId, response) =>
                  onSubagentExitPlanModeSubmit(run.runId, toolUseId, response)
                }
              />
            </div>
          ))
        : null}
    </div>
  )

  return (
    <>
      <SubagentTranscriptFetchProvider value={getSubagentTranscript ?? null}>
      <SubagentRunEntriesProvider value={getSubagentRunEntries ?? null}>
      <OpenLocalLinkProvider onOpenLocalLink={handleOpenLocalLinkClick}>
      <TranscriptRenderOptionsProvider
        value={pendingMainQuestion ? FOOTER_SURFACE_OPTIONS : INLINE_SURFACE_OPTIONS}
      >
      <GenUIHostProvider value={genuiHost}>
        <TranscriptList<ResolvedTranscriptRow>
          ref={listRef}
          data-transcript-scroller
          data={resolvedRows}
          extraData={extraData}
          keyExtractor={keyExtractor}
          getItemType={itemTypeOf}
          renderItem={renderItem}
          estimatedItemSize={48}
          initialScrollAtEnd
          maintainScrollAtEnd
          maintainScrollAtEndThreshold={0.1}
          maintainVisibleContentPosition
          onScroll={handleScroll}
          onStartReached={handleStartReached}
          onStartReachedThreshold={0.1}
          className="min-h-0 flex-initial overflow-x-hidden touch-pan-y [scrollbar-gutter:auto]"
          style={listScrollStyle}
          contentContainerStyle={TRANSCRIPT_END_SPACING}
          ListHeaderComponent={listHeader}
          ListFooterComponent={listFooter}
        />
      </GenUIHostProvider>
      </TranscriptRenderOptionsProvider>
      </OpenLocalLinkProvider>
      </SubagentRunEntriesProvider>
      </SubagentTranscriptFetchProvider>

      <ContextMenu onOpenChange={setLocalLinkMenuOpen}>
        <ContextMenuTrigger asChild>
          <span
            ref={localLinkMenuTriggerRef}
            aria-hidden="true"
            className="pointer-events-none fixed size-px opacity-0"
            style={{
              left: localLinkMenuTarget?.clientX ?? 0,
              top: localLinkMenuTarget?.clientY ?? 0,
            }}
          />
        </ContextMenuTrigger>
        {localLinkMenuTarget ? (
          <OpenExternalContextMenuContent
            isMac={isMac}
            editorPreset={editorPreset}
            editorCommandTemplate={editorCommandTemplate}
            includeFinder
            includePreview
            includeDefault
            onOpenExternal={(action, editor) => {
              runPendingAction(
                pendingActionKey("system.openExternal", localLinkMenuTarget.path),
                () => onOpenLocalLink(localLinkMenuTarget, action, editor),
              )
            }}
          />
        ) : null}
      </ContextMenu>

      {showEmptyState ? (
        <div
          className="pointer-events-none absolute inset-x-4 animate-fade-in"
          style={{
            top: headerOffsetPx,
            bottom: 0,
          }}
        >
          <div className="mx-auto flex h-full max-w-[750px] items-center justify-center">
            <div className="flex flex-col items-center justify-center gap-4 text-muted-foreground opacity-70">
              <Flower strokeWidth={1.5} className="kanna-empty-state-flower size-8 text-muted-foreground" />
              <div
                className="kanna-empty-state-text flex max-w-xs items-center text-center text-base font-normal text-muted-foreground"
                aria-label={EMPTY_STATE_TEXT}
              >
                <span className="relative inline-grid place-items-start">
                  <span className="invisible col-start-1 row-start-1 flex items-center whitespace-pre">
                    <span>{EMPTY_STATE_TEXT}</span>
                    <span className="kanna-typewriter-cursor-slot" aria-hidden="true" />
                  </span>
                  <span className="col-start-1 row-start-1 flex items-center whitespace-pre">
                    <span>{typedEmptyStateText}</span>
                    <span className="kanna-typewriter-cursor-slot" aria-hidden="true">
                      <span
                        className="kanna-typewriter-cursor"
                        data-typing-complete={isEmptyStateTypingComplete ? "true" : "false"}
                      />
                    </span>
                  </span>
                </span>
              </div>
            </div>
          </div>
        </div>
      ) : null}

      {isPageFileDragActive ? (
        <div className="pointer-events-none absolute inset-0 z-30">
          <div className="absolute inset-0 bg-background/70" />
          <div className="absolute inset-6 ">
            <div className="flex h-full items-center justify-center">
              <div className="flex flex-col items-center justify-center gap-3 text-center">
                <Upload className="mx-auto size-14 text-foreground" strokeWidth={1.75} />
                <div className="text-xl font-medium text-foreground">Drop up to {MAX_FILES_PER_DROP} files</div>
              </div>
            </div>
          </div>
        </div>
      ) : null}

    </>
  )
})

function keyExtractor(item: ResolvedTranscriptRow) {
  return item.id
}

function itemTypeOf(item: ResolvedTranscriptRow): string {
  return item.kind === "tool-group" ? item.kind : item.message.kind
}
