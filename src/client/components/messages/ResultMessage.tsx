import { useCallback } from "react"
import { describeCodexFailure, isRetryableCodexFailure } from "../../../shared/codex-error-classification"
import { TranscriptActionCard, type CardAction } from "../chat-ui/TranscriptActionCard"
import type { TranscriptMessageOf } from "../../../shared/types"
import { TurnDurationFooter } from "./TurnDurationFooter"
import { renderChatLinks } from "./renderChatLinks"

interface Props {
  message: TranscriptMessageOf<"result">
  onRetry?: (resultMessageId: string) => void | Promise<void>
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

export function ResultMessage({ message, onRetry }: Props) {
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

  return <TurnDurationFooter durationMs={message.durationMs} />
}
