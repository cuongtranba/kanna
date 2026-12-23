import { create } from "zustand"
import { omitKey } from "#client/lib/recordOps.ts"

export interface SavedTranscriptSelection {
  readonly startRowId: string
  readonly startOffset: number
  readonly endRowId: string
  readonly endOffset: number
  readonly text: string
}

interface TranscriptSelectionState {
  byChatId: Readonly<Record<string, SavedTranscriptSelection>>
  remember: (chatId: string, selection: SavedTranscriptSelection) => void
  forget: (chatId: string) => void
}

export const useTranscriptSelectionStore = create<TranscriptSelectionState>()((set) => ({
  byChatId: {},
  remember: (chatId, selection) => set((state) => ({ byChatId: { ...state.byChatId, [chatId]: selection } })),
  forget: (chatId) => set((state) => (chatId in state.byChatId ? { byChatId: omitKey(state.byChatId, chatId) } : state)),
}))
