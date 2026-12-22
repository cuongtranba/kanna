import { createScopedStore } from "../lib/createScopedStore"
import type { TranscriptViewer } from "./transcriptJumpStore"

export interface ReadingRow {
  readonly rowId: string
  readonly offset: number
}

interface ReadingPositionState {
  byViewer: ReadonlyMap<string, readonly ReadingRow[]>
  remember: (viewerKey: string, rows: readonly ReadingRow[]) => void
  forget: (viewerKey: string) => void
  keepOnly: (viewers: readonly TranscriptViewer[]) => void
}

export function viewerKeyOf({ chatId, paneId }: TranscriptViewer): string {
  return `${paneId ?? ""}\n${chatId}`
}

export const ReadingPositionStore = createScopedStore<void, ReadingPositionState>("ReadingPosition", () => (set) => ({
  byViewer: new Map(),
  remember: (viewerKey, rows) => set((state) => ({ byViewer: new Map(state.byViewer).set(viewerKey, rows) })),
  forget: (viewerKey) => set((state) => (state.byViewer.has(viewerKey) ? { byViewer: new Map([...state.byViewer].filter(([key]) => key !== viewerKey)) } : state)),
  keepOnly: (viewers) => set((state) => {
    const open = new Set(viewers.map(viewerKeyOf))
    const kept = [...state.byViewer].filter(([key]) => open.has(key))
    return kept.length === state.byViewer.size ? state : { byViewer: new Map(kept) }
  }),
}))
