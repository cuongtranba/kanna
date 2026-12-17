import { create } from "zustand"
import type { ChatHistoryPage, TranscriptEntry } from "../../shared/types"

export interface RunStepPages {
  readonly entries: readonly TranscriptEntry[]
  readonly olderCursor: string | null
  readonly hasOlder: boolean
}

interface InspectorActivityState {
  pages: Readonly<Record<string, RunStepPages>>
  expanded: Readonly<Record<string, boolean>>
  toggleRun: (runKey: string) => void
  appendPage: (runKey: string, page: ChatHistoryPage) => void
}

export function runStepsKey(chatId: string, runId: string): string {
  return `${chatId}\n${runId}`
}

export const useInspectorActivityStore = create<InspectorActivityState>()((set) => ({
  pages: {},
  expanded: {},
  toggleRun: (runKey) => set((state) => ({ expanded: { ...state.expanded, [runKey]: !state.expanded[runKey] } })),
  appendPage: (runKey, page) => set((state) => ({
    pages: {
      ...state.pages,
      [runKey]: {
        entries: [...(state.pages[runKey]?.entries ?? []), ...[...page.messages].reverse()],
        olderCursor: page.olderCursor,
        hasOlder: page.hasOlder,
      },
    },
  })),
}))
