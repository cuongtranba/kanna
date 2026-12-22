import { useCallback, useEffect, useId, useRef, type RefObject } from "react"
import type { TranscriptListHandle } from "./transcriptListHandle"
import type { ResolvedTranscriptRow } from "../KannaTranscript"
import type { TimerPort } from "../../ports/timerPort"
import { isSameViewer, useTranscriptJumpStore, type TranscriptJumpRequest } from "../../stores/transcriptJumpStore"
import { runDetached } from "../../lib/runDetached"

const POLL_MS = 50
const GIVE_UP_AFTER_POLLS = 80
const RESCROLL_EVERY_POLLS = 8
const HIGHLIGHT_MS = 2_000

function rowHoldsMessage(row: ResolvedTranscriptRow, messageId: string): boolean {
  return row.kind === "single" ? row.message.id === messageId : row.messages.some((message) => message.id === messageId)
}

type TranscriptJumpList = Pick<TranscriptListHandle, "getScrollableNode" | "scrollToIndex">

function messageElement(listRef: RefObject<TranscriptJumpList | null>, messageId: string): HTMLElement | null {
  const scrollNode = listRef.current?.getScrollableNode?.()
  if (!(scrollNode instanceof HTMLElement)) return null
  const match = [...scrollNode.querySelectorAll("[data-message-id]")].find((node) => node.getAttribute("data-message-id") === messageId)
  return match instanceof HTMLElement ? match : null
}

function reveal(target: HTMLElement, timer: TimerPort) {
  target.setAttribute("tabindex", "-1")
  target.setAttribute("data-jump-target", "")
  target.scrollIntoView({ block: "center" })
  target.focus({ preventScroll: true })
  timer.setTimeout(() => target.removeAttribute("data-jump-target"), HIGHLIGHT_MS)
}

export function useTranscriptJump(
  activeChatId: string | null,
  paneId: string | null,
  rows: readonly ResolvedTranscriptRow[],
  listRef: RefObject<TranscriptJumpList | null>,
  timer: TimerPort,
  expandToolGroup: (groupId: string) => void,
) {
  const viewerId = useId()
  const pending = useTranscriptJumpStore((store) => store.pending)
  const claimant = useTranscriptJumpStore((store) => store.claimant)
  const claim = useTranscriptJumpStore((store) => store.claim)
  const release = useTranscriptJumpStore((store) => store.release)
  const abandonUnclaimed = useTranscriptJumpStore((store) => store.abandonUnclaimed)
  const settle = useTranscriptJumpStore((store) => store.settle)
  const rowsRef = useRef(rows)

  useEffect(() => {
    rowsRef.current = rows
  }, [rows])

  const scrollToRow = useCallback((index: number) => {
    const scrolling = listRef.current?.scrollToIndex({ index, animated: false, viewPosition: 0.2 })
    if (scrolling) runDetached("transcript jump", scrolling)
  }, [listRef])

  useEffect(() => {
    if (pending === null || activeChatId === null || !isSameViewer(pending.viewer, { chatId: activeChatId, paneId })) return
    if (claimant === null) {
      claim(pending.nonce, viewerId)
      return
    }
    if (claimant !== viewerId) return
    const request: TranscriptJumpRequest = pending
    let timeoutId: number | null = null

    const poll = (attempt: number) => {
      timeoutId = null
      const current = rowsRef.current
      const index = current.findIndex((row) => rowHoldsMessage(row, request.messageId))
      const row = current[index]
      if (row === undefined) {
        if (current.length > 0 || attempt >= GIVE_UP_AFTER_POLLS) settle(request.nonce, "not-loaded")
        else timeoutId = timer.setTimeout(() => poll(attempt + 1), POLL_MS)
        return
      }
      expandToolGroup(row.id)
      const target = messageElement(listRef, request.messageId)
      if (target !== null) {
        reveal(target, timer)
        settle(request.nonce, "shown")
        return
      }
      if (attempt >= GIVE_UP_AFTER_POLLS) {
        settle(request.nonce, "not-loaded")
        return
      }
      if (attempt % RESCROLL_EVERY_POLLS === 0) scrollToRow(index)
      timeoutId = timer.setTimeout(() => poll(attempt + 1), POLL_MS)
    }

    poll(0)
    return () => {
      if (timeoutId !== null) timer.clearTimeout(timeoutId)
      release(request.nonce, viewerId)
      timer.setTimeout(() => abandonUnclaimed(request.nonce), 0)
    }
  }, [abandonUnclaimed, activeChatId, claim, claimant, expandToolGroup, listRef, paneId, pending, release, scrollToRow, settle, timer, viewerId])
}
