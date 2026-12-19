import { useCallback } from "react"
import { describeCodexFailure, isRetryableCodexFailure } from "../../../shared/codex-error-classification"
import { TranscriptActionCard, type CardAction } from "../chat-ui/TranscriptActionCard"
import type { TranscriptMessageOf } from "../../../shared/types"
import { TurnDurationFooter } from "./TurnDurationFooter"
import { renderChatLinks } from "./renderChatLinks"
import type { CompletedTurn } from "../../app/derived"
import { CARD_BOX, CARD_GHOST_ACTION, TOUCH_HIT_AREA } from "../../app/ChatPage/detail/cardActions"
import { Button } from "../ui/button"
import { WorkspaceIcon } from "../workspace/WorkspaceIcon"
import { cn } from "../../lib/utils"

interface Props {
  message: TranscriptMessageOf<"result">
  onRetry?: (resultMessageId: string) => void | Promise<void>
  completedTurn?: CompletedTurn | null
  durationVisible?: boolean
  onViewChanges?: () => void
}

interface RetryableFailureCardProps {
  resultMessageId: string
  body: string
  onRetry: (resultMessageId: string) => void | Promise<void>
}

function RetryableFailureCard({ resultMessageId, body, onRetry }: RetryableFailureCardProps) {
  const handleRetry = useCallback(() => onRetry(resultMessageId), [onRetry, resultMessageId])
  const actions: CardAction[] = [
    { id: "retry", label: "Retry", variant: "primary", onClick: handleRetry },
  ]
  return (
    <div>
      <TranscriptActionCard title="Turn failed" tone="error" body={body} actions={actions} />
    </div>
  )
}

export function ResultMessage({ message, onRetry, completedTurn = null, durationVisible = true, onViewChanges }: Props) {
  if (!message.success) {
    const tag = message.codexErrorInfo
    const body = (tag ? describeCodexFailure(tag, null) : null) ?? message.result ?? ""
    const hasBody = body.trim().length > 0
    const retryable = tag !== undefined && isRetryableCodexFailure(tag)

    let card: React.ReactNode = null
    if (retryable && onRetry) {
      card = <RetryableFailureCard resultMessageId={message.id} body={body} onRetry={onRetry} />
    } else if (hasBody) {
      card = (
        <div className="rounded-[14px] border border-destructive/20 bg-destructive/10 px-[17px] py-3 text-sm whitespace-pre-wrap [overflow-wrap:anywhere] text-destructive-text">
          {renderChatLinks(body)}
        </div>
      )
    }

    return (
      <>
        {card}
        {message.durationMs > 0 ? (
          <TurnDurationFooter durationMs={message.durationMs} prefix="Failed after" />
        ) : null}
      </>
    )
  }

  const footer = durationVisible ? <TurnDurationFooter durationMs={message.durationMs} /> : null
  if (!completedTurn) return footer
  return (
    <>
      <div data-turn-outcome="completed" className={cn(CARD_BOX, "mt-0 flex flex-wrap items-center gap-x-[9px] gap-y-1")}>
        <span className="flex min-w-0 items-center gap-[9px] px-2.5 py-2 text-sm leading-[1.45] text-foreground">
          <WorkspaceIcon name="done" />
          Completed
        </span>
        {completedTurn.changedFiles && onViewChanges ? (
          <Button variant="none" size="none" onClick={onViewChanges} className={cn(TOUCH_HIT_AREA, "ml-auto shrink-0", CARD_GHOST_ACTION)}>
            <WorkspaceIcon name="code" />
            View changes
          </Button>
        ) : null}
      </div>
      {footer}
    </>
  )
}
