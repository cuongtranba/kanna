export interface TranscriptListState {
  isFollowingEnd: boolean
  isAtEnd: boolean
}

export interface TranscriptListHandle {
  getState(): TranscriptListState
  scrollToEnd(options: { animated?: boolean }): Promise<void> | void
  scrollToIndex(options: { index: number, animated?: boolean, viewPosition?: number }): Promise<void> | void
  getScrollableNode(): HTMLElement | null
}
