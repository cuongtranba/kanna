import { useId, useMemo } from "react"
import { CARD_GHOST_ACTION } from "#client/app/ChatPage/detail/cardActions.ts"
import { belongsToProject, composerHoldsMessage, heldSendsOf, useChatInputStore, type HeldSend, type OtherDraft } from "#client/stores/chatInputStore.ts"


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

const NO_OTHER_DRAFTS: readonly OtherDraft[] = []

function OtherDraftNotice({ owner, draft, composerHolds }: { owner: string; draft: OtherDraft; composerHolds: boolean }) {
  const hintId = useId()
  const openOtherDraft = useChatInputStore((state) => state.openOtherDraft)
  const discardOtherDraft = useChatInputStore((state) => state.discardOtherDraft)
  const files = draft.attachments.map((attachment) => attachment.displayName)
  const label = draft.text || files.join(", ")
  return (
    <div role="group" aria-label="Draft from another tab" className="mt-2 flex flex-wrap items-center gap-x-1 gap-y-1 rounded-[12px] bg-secondary px-3 py-2 text-sm">
      <p className="min-w-0 basis-full break-words text-foreground">Another tab or an earlier visit saved a different draft for this session.</p>
      {draft.text ? <p className="min-w-0 basis-full line-clamp-2 break-words text-muted-foreground">“{draft.text}”</p> : null}
      {files.length > 0 ? <p className="min-w-0 basis-full truncate text-muted-foreground">{files.join(", ")}</p> : null}
      {composerHolds ? <p id={hintId} className="min-w-0 basis-full break-words text-muted-foreground">Send or clear the current message to open this one.</p> : null}
      <button
        type="button"
        disabled={composerHolds}
        aria-describedby={composerHolds ? hintId : undefined}
        onClick={() => openOtherDraft(owner, draft.slot)}
        className={CARD_GHOST_ACTION}
      >
        Open<span className="sr-only"> “{label}”</span>
      </button>
      <button type="button" onClick={() => discardOtherDraft(owner, draft.slot)} className={CARD_GHOST_ACTION}>
        Discard<span className="sr-only"> “{label}”</span>
      </button>
    </div>
  )
}

export function HeldSends({ owner, projectId }: { owner: string; projectId: string | null }) {
  const sends = useChatInputStore((state) => heldSendsOf(state, owner))
  const others = useChatInputStore((state) => state.otherDrafts[owner] ?? NO_OTHER_DRAFTS)
  const composerHolds = useChatInputStore((state) => composerHoldsMessage(state, owner))
  const settled = useMemo(() => sends.filter((send) => send.status !== "pending" && belongsToProject(send, projectId)), [projectId, sends])
  if (settled.length === 0 && others.length === 0) return null
  return (
    <>
      {settled.map((send) => <HeldSendNotice key={send.sendId} owner={owner} send={send} composerHolds={composerHolds} />)}
      {others.map((draft) => <OtherDraftNotice key={draft.slot} owner={owner} draft={draft} composerHolds={composerHolds} />)}
    </>
  )
}
