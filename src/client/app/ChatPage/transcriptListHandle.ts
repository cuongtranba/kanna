export const SCROLL_QUANTUM_PX = 1
export const USER_SCROLL_INPUTS = ["wheel", "touchstart", "touchmove", "keydown", "pointerdown"] as const

export function restingBoxOf(row: Element): DOMRect {
  return (row.parentElement ?? row).getBoundingClientRect()
}

export interface TranscriptListState {
  isFollowingEnd: boolean
  isAtEnd: boolean
  isPlacing: boolean
}

export interface TranscriptRowPlacement {
  rowId: string
  offset: number
}

export interface TranscriptListHandle {
  getState(): TranscriptListState
  scrollToEnd(options: { animated?: boolean }): Promise<void> | void
  scrollToIndex(options: { index: number, animated?: boolean, viewPosition?: number }): Promise<void> | void
  placeRow(row: TranscriptRowPlacement): void
  getScrollableNode(): HTMLElement | null
}
