import { create } from "zustand"
import { omitKey } from "../lib/recordOps"

export type TranscriptJumpOutcome = "looking" | "shown" | "not-loaded"

export interface TranscriptJumpRequest {
  readonly chatId: string
  readonly messageId: string
  readonly sourceKey: string
  readonly nonce: string
}

interface TranscriptJumpState {
  pending: TranscriptJumpRequest | null
  outcomes: Readonly<Record<string, TranscriptJumpOutcome>>
  requestJump: (chatId: string, messageId: string, sourceKey: string) => void
  settle: (nonce: string, outcome: Exclude<TranscriptJumpOutcome, "looking">) => void
  cancelFor: (chatId: string) => void
}

let jumpCounter = 0

export const useTranscriptJumpStore = create<TranscriptJumpState>()((set) => ({
  pending: null,
  outcomes: {},
  requestJump: (chatId, messageId, sourceKey) => {
    jumpCounter += 1
    set((state) => ({
      pending: { chatId, messageId, sourceKey, nonce: String(jumpCounter) },
      outcomes: { ...state.outcomes, [sourceKey]: "looking" },
    }))
  },
  settle: (nonce, outcome) => set((state) => {
    if (state.pending?.nonce !== nonce) return state
    return { pending: null, outcomes: { ...state.outcomes, [state.pending.sourceKey]: outcome } }
  }),
  cancelFor: (chatId) => set((state) => {
    if (state.pending?.chatId !== chatId) return state
    return { pending: null, outcomes: omitKey(state.outcomes, state.pending.sourceKey) }
  }),
}))
