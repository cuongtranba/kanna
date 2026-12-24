import type { LegendListRef } from "@legendapp/list/react"
import { runDetached } from "#client/lib/runDetached.ts"

export const EMPTY_STATE_TEXT = "What are we building?"
export const EMPTY_STATE_TYPING_INTERVAL_MS = 19
export const CHAT_NAVBAR_OFFSET_PX = 58
export const PINNED_HEADER_MIN_PANE_HEIGHT_PX = 600
export const TRANSCRIPT_COLUMN_CONTAINER_CLASS = "@container/transcript-column"
export const TRANSCRIPT_COLUMN_CLASS = "mx-auto w-[86cqw] max-w-[750px] max-wide:w-[91cqw]"
export const TRANSCRIPT_SCROLLER_GUTTER_CLASS = "[scrollbar-gutter:stable_both-edges]"
export const PANEL_TOGGLE_SETTLE_MS = 350
export const TRANSCRIPT_TOUCH_HOLD_LIMIT_PX = 2000

const TRANSCRIPT_END_EDGE_PX = 4

export function isTranscriptPinnedToEnd(list: LegendListRef | null, scrollNode: HTMLElement | null): boolean | null {
  const state = list?.getState?.()
  if (state?.isFollowingEnd) return true
  if (scrollNode) {
    return scrollNode.scrollHeight - scrollNode.clientHeight - scrollNode.scrollTop <= TRANSCRIPT_END_EDGE_PX
  }
  return state ? state.isAtEnd : null
}

export function hasFileDragTypes(types: Iterable<string>) {
  return Array.from(types).includes("Files")
}

export function scrollTranscriptListToEnd(list: LegendListRef | null, animated: boolean): void {
  const task = list?.scrollToEnd?.({ animated })
  if (task) runDetached("transcript.scrollToEnd", task)
}
