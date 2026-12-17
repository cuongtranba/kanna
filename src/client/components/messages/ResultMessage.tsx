import { useCallback } from "react"
import { describeCodexFailure, isRetryableCodexFailure } from "#shared/codex-error-classification.ts"
import { TranscriptActionCard, type CardAction } from "#client/components/chat-ui/TranscriptActionCard.tsx"
import type { TranscriptMessageOf } from "#shared/types.ts"
import { TurnDurationFooter } from "#client/components/messages/TurnDurationFooter.tsx"
import { renderChatLinks } from "#client/components/messages/renderChatLinks.tsx"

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
    <div className="mx-2 my-1">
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
        <div className="px-4 py-3 mx-2 my-1 rounded-lg bg-destructive/10 border border-destructive/20 text-destructive text-sm whitespace-pre-wrap">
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
