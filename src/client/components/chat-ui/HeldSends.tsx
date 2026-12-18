import { useId, useMemo } from "react"
import { CARD_GHOST_ACTION } from "../../app/ChatPage/detail/cardActions"
import { belongsToProject, composerHoldsMessage, heldSendsOf, useChatInputStore, type HeldSend } from "../../stores/chatInputStore"


function statusLine(send: HeldSend): string {
  if (send.status === "failed") return `Not sent: ${send.error ?? "the server refused it"}`
  return "Not confirmed as sent. Check the conversation before restoring it."
}

function HeldSendNotice({ owner, send, composerHolds }: { owner: string; send: HeldSend; composerHolds: boolean }) {
  const hintId = useId()
  const restoreSend = useChatInputStore((state) => state.restoreSend)
  const dismissSend = useChatInputStore((state) => state.dismissSend)
  const files = send.attachments.map((attachment) => attachment.displayName)
  return (
    <div role="group" aria-label="Message not sent" className="mt-2 flex flex-wrap items-center gap-x-1 gap-y-1 rounded-[12px] bg-secondary px-3 py-2 text-sm">
      <p className="min-w-0 basis-full break-words text-foreground">{statusLine(send)}</p>
      <p className="min-w-0 basis-full line-clamp-2 break-words text-muted-foreground">“{send.text}”</p>
      {files.length > 0 ? <p className="min-w-0 basis-full truncate text-muted-foreground">{files.join(", ")}</p> : null}
      {composerHolds ? <p id={hintId} className="min-w-0 basis-full break-words text-muted-foreground">Send or clear the current message to restore this one.</p> : null}
      <button
        type="button"
        disabled={composerHolds}
        aria-describedby={composerHolds ? hintId : undefined}
        onClick={() => restoreSend(owner, send.sendId)}
        className={CARD_GHOST_ACTION}
      >
        Restore<span className="sr-only"> “{send.text}”</span>
      </button>
      <button type="button" onClick={() => dismissSend(owner, send.sendId)} className={CARD_GHOST_ACTION}>
        Discard<span className="sr-only"> “{send.text}”</span>
      </button>
    </div>
  )
}

export function HeldSends({ owner, projectId }: { owner: string; projectId: string | null }) {
  const sends = useChatInputStore((state) => heldSendsOf(state, owner))
  const composerHolds = useChatInputStore((state) => composerHoldsMessage(state, owner))
  const settled = useMemo(() => sends.filter((send) => send.status !== "pending" && belongsToProject(send, projectId)), [projectId, sends])
  if (settled.length === 0) return null
  return (
    <>
      {settled.map((send) => <HeldSendNotice key={send.sendId} owner={owner} send={send} composerHolds={composerHolds} />)}
    </>
  )
}
