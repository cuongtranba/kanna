import { useCallback } from "react"
import { outboundRetryState } from "#shared/inbox/policy.ts"
import type { InboxOutboundMessage, InboxThread } from "#shared/inbox/types.ts"
import { Button } from "#client/components/ui/button.tsx"
import { StateMarkLabel } from "#client/components/ui/state-mark.tsx"
import { HoverHint } from "#client/components/ui/truncated-text.tsx"
import { sendCommandWithFeedback, surfaceErrorIn } from "#client/lib/commandFeedback.ts"
import { formatStartedClock } from "#client/lib/formatters.ts"
import { outboundAuthorLabel, outboundProvenanceHint } from "#client/lib/inboxAutonomy.ts"
import { outboundStatusDisplay } from "#client/lib/inboxPresentation.ts"
import { useInboxStore } from "#client/stores/inboxStore.ts"
import { pendingActionKey, runPendingAction, usePendingAction } from "#client/stores/pendingActionsStore.ts"
import { useOptionalKannaSocket } from "#client/app/KannaSocketProvider.tsx"

interface Props {
  thread: InboxThread
  outbound: InboxOutboundMessage
}

function AuthorLabel({ outbound }: { outbound: InboxOutboundMessage }) {
  const label = <span className="font-medium text-foreground">{outboundAuthorLabel(outbound)}</span>
  const hint = outboundProvenanceHint(outbound)
  return hint === null ? label : <HoverHint label={hint} side="top">{label}</HoverHint>
}

export function InboxOutboundEntry({ thread, outbound }: Props) {
  const socket = useOptionalKannaSocket()
  const confirming = useInboxStore((state) => state.retryConfirming[outbound.id] === true)
  const retryError = useInboxStore((state) => state.retryErrors[outbound.id] ?? null)
  const retryKey = pendingActionKey("inbox.retrySend", outbound.id)
  const retrying = usePendingAction(retryKey)
  const display = outboundStatusDisplay(outbound)
  const retryState = outboundRetryState(thread, outbound.id)
  const needsConfirm = retryState.kind === "needs_confirm"
  const threadId = thread.id

  const sendAgain = useCallback(
    (confirmDuplicate: boolean) => {
      const settle = (error: string | null) => useInboxStore.getState().settleRetry(outbound.id, error)
      runPendingAction(retryKey, () =>
        surfaceErrorIn(settle, async () => {
          await sendCommandWithFeedback(socket, {
            type: "inbox.retrySend",
            threadId,
            outboundId: outbound.id,
            ...(confirmDuplicate ? { confirmDuplicate: true } : {}),
          })
          useInboxStore.getState().dismissRetryConfirm(outbound.id)
        }),
      )
    },
    [outbound.id, retryKey, socket, threadId],
  )
  const handleRetry = useCallback(() => {
    if (needsConfirm) useInboxStore.getState().askRetryConfirm(outbound.id)
    else sendAgain(false)
  }, [needsConfirm, outbound.id, sendAgain])
  const handleConfirm = useCallback(() => sendAgain(true), [sendAgain])
  const handleCancel = useCallback(() => useInboxStore.getState().dismissRetryConfirm(outbound.id), [outbound.id])

  return (
    <li className="flex flex-col items-end py-1.5">
      <div className="min-w-0 max-w-[85%]">
        <div className="flex items-baseline justify-end gap-3 px-1 pb-1 text-xs text-muted-foreground">
          <AuthorLabel outbound={outbound} />
          <span className="font-mono tabular-nums">{formatStartedClock(outbound.ts)}</span>
        </div>
        <div className="rounded-2xl rounded-br-sm bg-primary px-3.5 py-2">
          <p className="whitespace-pre-wrap break-words text-sm text-primary-foreground">{outbound.text}</p>
        </div>
        <div className="mt-1 flex flex-wrap items-center justify-end gap-x-3 gap-y-1 px-1">
          <StateMarkLabel tone={display.tone} label={display.label} className="min-w-0 break-words" />
          {retryState.kind !== "refused" && !confirming ? (
            <Button variant="link" size="none" className="h-auto text-xs" pending={retrying} onClick={handleRetry}>
              Retry
            </Button>
          ) : null}
        </div>
        {retryError === null ? null : (
          <p role="alert" className="mt-1 px-1 text-right text-xs break-words text-destructive-text">
            {retryError}
          </p>
        )}
        {confirming ? (
          <div role="alert" className="mt-2 space-y-2 rounded-lg border border-border bg-muted px-3 py-2">
            <p className="text-xs text-foreground">
              The first attempt may already have been delivered. Sending again may deliver this message twice.
            </p>
            <div className="flex items-center gap-2">
              <Button size="sm" pending={retrying} onClick={handleConfirm}>
                Send again
              </Button>
              <Button variant="ghost" size="sm" disabled={retrying} onClick={handleCancel}>
                Cancel
              </Button>
            </div>
          </div>
        ) : null}
      </div>
    </li>
  )
}
