import { withScopedStore } from "#client/lib/createScopedStore.tsx"
import { useCallback, useRef, useEffect, type KeyboardEvent as ReactKeyboardEvent, type ReactNode } from "react"
import { Check, Eraser, Pencil, CornerDownLeft, ChevronDown, Copy } from "lucide-react"
import { WorkspaceIcon } from "#client/components/workspace/WorkspaceIcon.tsx"
import { CARD_BOX, CARD_GHOST_ACTION, CARD_PRIMARY_ACTION } from "#client/app/ChatPage/detail/cardActions.ts"
import type { HydratedToolCall } from "#shared/types.ts"
import { Button } from "#client/components/ui/button.tsx"
import { cn } from "#client/lib/utils.ts"
import { runDetached } from "#client/lib/runDetached.ts"
import { pendingActionKey, runPendingAction, usePendingAction } from "#client/stores/pendingActionsStore.ts"
import { useTranscriptRenderOptions } from "#client/components/messages/render-context.tsx"
import { TRANSCRIPT_PROSE_CLASS } from "#client/components/messages/TextMessage.tsx"
import { renderMarkdownBlocks } from "#client/components/lexical/markdown/renderMessage.tsx"
import { ExitPlanModeMessageStore } from "#client/components/messages/ExitPlanModeMessage.store.ts"
import { useCopyFeedback, type CopyFeedbackPorts } from "#client/stores/copyFeedbackStore.ts"
import { isDecisionNoLongerPending, toError } from "#shared/errors.ts"

interface Props {
  message: Extract<HydratedToolCall, { toolKind: "exit_plan_mode" }>
  onConfirm: (toolUseId: string, confirmed: boolean, clearContext?: boolean, message?: string) => Promise<void>
  isLatest: boolean
  ports?: CopyFeedbackPorts
}

export function useExitPlanModeResponding(toolId: string): boolean {
  const approvingClear = usePendingAction(pendingActionKey("exitPlanMode.approveClear", toolId))
  const approving = usePendingAction(pendingActionKey("exitPlanMode.approve", toolId))
  const adjusting = usePendingAction(pendingActionKey("exitPlanMode.adjust", toolId))
  return approvingClear || approving || adjusting
}

function ExitPlanModeMessageInner({ message, onConfirm, isLatest, ports = {} }: Props) {
  const renderOptions = useTranscriptRenderOptions()
  const { copied, copy } = useCopyFeedback(ports)
  const isComplete = Boolean(message.result)
  const expanded = ExitPlanModeMessageStore.useScopedStore((s) => s.expanded)
  const showEditInput = ExitPlanModeMessageStore.useScopedStore((s) => s.showEditInput)
  const editMessage = ExitPlanModeMessageStore.useScopedStore((s) => s.editMessage)
  const setExpanded = ExitPlanModeMessageStore.useScopedStore((s) => s.setExpanded)
  const setEditMessage = ExitPlanModeMessageStore.useScopedStore((s) => s.setEditMessage)
  const openEdit = ExitPlanModeMessageStore.useScopedStore((s) => s.openEdit)
  const cancelEdit = ExitPlanModeMessageStore.useScopedStore((s) => s.cancelEdit)
  const answeredElsewhere = ExitPlanModeMessageStore.useScopedStore((s) => s.answeredElsewhere)
  const sendError = ExitPlanModeMessageStore.useScopedStore((s) => s.sendError)
  const beginSend = ExitPlanModeMessageStore.useScopedStore((s) => s.beginSend)
  const markAnsweredElsewhere = ExitPlanModeMessageStore.useScopedStore((s) => s.markAnsweredElsewhere)
  const markSendFailed = ExitPlanModeMessageStore.useScopedStore((s) => s.markSendFailed)
  const textareaRef = useRef<HTMLTextAreaElement>(null)
  const approveClearKey = pendingActionKey("exitPlanMode.approveClear", message.toolId)
  const approveKey = pendingActionKey("exitPlanMode.approve", message.toolId)
  const adjustKey = pendingActionKey("exitPlanMode.adjust", message.toolId)
  const approvingClear = usePendingAction(approveClearKey)
  const approving = usePendingAction(approveKey)
  const adjusting = usePendingAction(adjustKey)
  const responding = approvingClear || approving || adjusting

  const send = useCallback((key: string, confirmed: boolean, clearContext?: boolean, text?: string) => {
    if (responding) return
    runPendingAction(key, async () => {
      beginSend()
      try {
        await onConfirm(message.toolId, confirmed, clearContext, text)
      } catch (error) {
        const failure = toError(error)
        if (isDecisionNoLongerPending(failure)) markAnsweredElsewhere()
        else markSendFailed(failure.message)
      }
    })
  }, [responding, beginSend, onConfirm, message.toolId, markAnsweredElsewhere, markSendFailed])
  const handleApproveClear = useCallback(() => send(approveClearKey, true, true), [send, approveClearKey])
  const handleApprove = useCallback(() => send(approveKey, true), [send, approveKey])
  const handleAdjust = useCallback(() => {
    const trimmed = editMessage.trim()
    if (!trimmed) return
    send(adjustKey, false, undefined, trimmed)
  }, [editMessage, send, adjustKey])

  const handleEditKeyDown = useCallback((e: ReactKeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === "Enter" && !e.shiftKey && editMessage.trim()) {
      e.preventDefault()
      handleAdjust()
    }
    if (e.key === "Escape") {
      cancelEdit()
    }
  }, [editMessage, handleAdjust, cancelEdit])
  const input = message.input

  useEffect(() => {
    if (showEditInput && textareaRef.current) {
      textareaRef.current.focus()
    }
  }, [showEditInput])

  const handleCopy = () => {
    if (!input?.plan) return
    runDetached("copy plan", copy(input.plan))
  }

  const result = isComplete ? message.result : null
  const isDiscarded = result?.discarded === true

  let resultLabel: string
  if (isDiscarded) {
    resultLabel = "Discarded"
  } else if (result?.clearContext) {
    resultLabel = "Approved & Cleared Context"
  } else if (result?.confirmed) {
    resultLabel = "Approved"
  } else if (result?.message) {
    resultLabel = `Adjusted: "${result.message}"`
  } else {
    resultLabel = "Adjusted Plan"
  }

  let planFooter: ReactNode
  if (isComplete) {
    planFooter = (
      <div className="flex items-center">
        <span
          className="inline max-w-full rounded-[9px] bg-chip px-2.5 py-2 text-sm text-foreground/70 leading-relaxed [overflow-wrap:anywhere]"
        >
          <em>{resultLabel}</em>
          <CornerDownLeft className="inline h-4 w-4 ml-1.5 -mt-0.5" />
        </span>
      </div>
    )
  } else if (answeredElsewhere) {
    planFooter = (
      <div className="flex flex-col items-start gap-1">
        <span className="inline rounded-[9px] bg-chip px-2.5 py-2 text-sm text-foreground/70 leading-relaxed">No longer waiting</span>
        <p className="text-sm text-muted-foreground text-pretty">Your choice was not sent. This plan was answered in another window or stopped waiting.</p>
      </div>
    )
  } else if (!isLatest) {
    planFooter = (
      <div className="flex">
        <span className="inline text-sm text-muted-foreground italic">Plan pending (newer prompt active)</span>
      </div>
    )
  } else if (renderOptions.readonly) {
    planFooter = (
      <div className="flex">
        <span className="inline text-sm text-muted-foreground italic">Plan pending in original session</span>
      </div>
    )
  } else {
    planFooter = (
      <div className="flex flex-col gap-3">
        {sendError ? (
          <p role="alert" className="text-sm text-destructive-text text-pretty">Your choice was not sent: {sendError}</p>
        ) : null}
        {!showEditInput && (
          <div className="flex flex-wrap items-center gap-[9px]">
            <Button
              variant="none"
              size="none"
              pending={approving}
              disabled={responding}
              onClick={handleApprove}
              className={CARD_PRIMARY_ACTION}
            >
              {approving ? null : <WorkspaceIcon name="done" />}
              Approve
            </Button>
            <Button
              variant="none"
              size="none"
              pending={approvingClear}
              disabled={responding}
              onClick={handleApproveClear}
              className={CARD_GHOST_ACTION}
            >
              {approvingClear ? null : <Eraser aria-hidden className="size-[18px]" strokeWidth={1.7} />}
              Approve & Clear
            </Button>
            <Button
              variant="none"
              size="none"
              disabled={responding}
              onClick={openEdit}
              className={CARD_GHOST_ACTION}
            >
              <Pencil aria-hidden className="size-[18px]" strokeWidth={1.7} />
              Suggest Edits
            </Button>
          </div>
        )}

        {showEditInput && (
          <div className="flex flex-col gap-2">
            <textarea
              ref={textareaRef}
              value={editMessage}
              onChange={(e) => setEditMessage(e.target.value)}
              onKeyDown={handleEditKeyDown}
              placeholder="Describe what you'd like to change..."
              rows={3}
              className="w-full resize-none rounded-[9px] border border-input bg-field px-[11px] py-2.5 text-15 text-foreground outline-none placeholder:text-placeholder focus-visible:border-compose-focus"
            />
            <div className="flex flex-wrap items-center gap-[9px]">
              <Button
                variant="none"
                size="none"
                pending={adjusting}
                disabled={!editMessage.trim() || responding}
                onClick={handleAdjust}
                className={CARD_PRIMARY_ACTION}
              >
                {adjusting ? null : <WorkspaceIcon name="send" />}
                Adjust Plan
              </Button>
              <Button
                variant="none"
                size="none"
                onClick={cancelEdit}
                className={CARD_GHOST_ACTION}
              >
                <WorkspaceIcon name="close" />
                Cancel
              </Button>
            </div>
          </div>
        )}
      </div>
    )
  }

  return (
    <div data-plan-proposal>
      <div className="relative overflow-hidden group/plan">
        <div className={cn(
          "overflow-auto no-pre-highlight transition-colors",
          isComplete && !expanded && "max-h-[min(400px,40vh)]",
          isComplete && "hover:!pb-[32px]"
        )}>
          {isComplete && (
            <Button
              variant="ghost"
              className={`absolute z-10 bottom-2 pr-2.5 !pl-3.5 h-[34px] inline-flex gap-1 text-sm left-[50%] -translate-x-[50%] text-muted-foreground bg-background hover:text-foreground opacity-0 group-hover/plan:opacity-100 transition-[color,opacity] rounded-md border border-border`}
              onClick={() => setExpanded(!expanded)}
            >
              {expanded ? "Show Less" : "Show More"}
              <ChevronDown className={`size-3.5 transition-transform ${expanded ? "rotate-180" : ""}`} />
            </Button>
          )}
          {input?.plan ? (
            <div className={TRANSCRIPT_PROSE_CLASS}>
              {renderMarkdownBlocks(input.plan)}
            </div>
          ) : (
            <p className="text-sm text-muted-foreground">No plan provided</p>
          )}
        </div>
      </div>

      <div className={cn(CARD_BOX, "flex items-start gap-[9px]")}>
        <div className="min-w-0 flex-1 break-words">{planFooter}</div>
        {input?.plan ? (
          <Button
            variant="none"
            size="none"
            aria-label={copied ? "Copied" : "Copy plan"}
            className={cn(CARD_GHOST_ACTION, "shrink-0 text-muted-foreground", !copied && "hover:text-foreground")}
            onClick={handleCopy}
          >
            {copied ? <Check aria-hidden className="size-[18px] text-success-text" /> : <Copy aria-hidden className="size-[18px]" strokeWidth={1.7} />}
          </Button>
        ) : null}
      </div>
    </div>
  )
}

export const ExitPlanModeMessage = withScopedStore(ExitPlanModeMessageStore, ExitPlanModeMessageInner)
