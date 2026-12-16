import { useEffect, type RefObject } from "react"
import type { LegendListRef } from "@legendapp/list/react"
import type { ResolvedTranscriptRow } from "../KannaTranscript"
import type { TimerPort } from "../../ports/timerPort"
import { useTranscriptJumpStore } from "../../stores/transcriptJumpStore"
import { runDetached } from "../../lib/runDetached"

const FOCUS_ATTEMPTS_MS = [60, 250] as const
const HIGHLIGHT_MS = 2_000

function rowHoldsMessage(row: ResolvedTranscriptRow, messageId: string): boolean {
  return row.kind === "single" ? row.message.id === messageId : row.messages.some((message) => message.id === messageId)
}

function rowElement(listRef: RefObject<LegendListRef | null>, rowId: string): HTMLElement | null {
  const scrollNode = listRef.current?.getScrollableNode?.()
  if (!(scrollNode instanceof HTMLElement)) return null
  const match = [...scrollNode.querySelectorAll("[data-transcript-row-id]")].find((node) => node.getAttribute("data-transcript-row-id") === rowId)
  return match instanceof HTMLElement ? match : null
}

export function useTranscriptJump(activeChatId: string | null, rows: readonly ResolvedTranscriptRow[], listRef: RefObject<LegendListRef | null>, timer: TimerPort) {
  const pending = useTranscriptJumpStore((store) => store.pending)
  const settle = useTranscriptJumpStore((store) => store.settle)

  useEffect(() => {
    if (pending === null || pending.chatId !== activeChatId) return
    const index = rows.findIndex((row) => rowHoldsMessage(row, pending.messageId))
    const row = rows[index]
    if (row === undefined) {
      settle(pending.nonce, "not-loaded")
      return
    }
    const scrolling = listRef.current?.scrollToIndex({ index, animated: false, viewPosition: 0.2 })
    if (scrolling) runDetached("transcript jump", scrolling)
    const timers = FOCUS_ATTEMPTS_MS.map((delay, attempt) => timer.setTimeout(() => {
      const target = rowElement(listRef, row.id)
      const lastAttempt = attempt === FOCUS_ATTEMPTS_MS.length - 1
      if (target === null) {
        if (lastAttempt) settle(pending.nonce, "not-loaded")
        return
      }
      target.setAttribute("tabindex", "-1")
      target.setAttribute("data-jump-target", "")
      target.focus({ preventScroll: true })
      timer.setTimeout(() => target.removeAttribute("data-jump-target"), HIGHLIGHT_MS)
      settle(pending.nonce, "shown")
    }, delay))
    return () => timers.forEach((id) => timer.clearTimeout(id))
  }, [activeChatId, listRef, pending, rows, settle, timer])
}
