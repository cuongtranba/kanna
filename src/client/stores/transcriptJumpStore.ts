import { create } from "zustand"
import { omitKey } from "#client/lib/recordOps.ts"

export type TranscriptJumpOutcome = "looking" | "shown" | "not-loaded"

export interface TranscriptViewer {
  readonly chatId: string
  readonly paneId: string | null
}

export function isSameViewer(a: TranscriptViewer, b: TranscriptViewer): boolean {
  return a.chatId === b.chatId && a.paneId === b.paneId
}

export interface TranscriptJumpRequest {
  readonly viewer: TranscriptViewer
  readonly messageId: string
  readonly sourceKey: string
  readonly nonce: string
}

interface TranscriptJumpState {
  pending: TranscriptJumpRequest | null
  claimant: string | null
  outcomes: Readonly<Record<string, TranscriptJumpOutcome>>
  requestJump: (viewer: TranscriptViewer, messageId: string, sourceKey: string) => void
  claim: (nonce: string, viewerId: string) => void
  release: (nonce: string, viewerId: string) => void
  abandonUnclaimed: (nonce: string) => void
  cancel: (nonce: string) => void
  settle: (nonce: string, outcome: Exclude<TranscriptJumpOutcome, "looking">) => void
}

let jumpCounter = 0

function withoutLooking(outcomes: Readonly<Record<string, TranscriptJumpOutcome>>, pending: TranscriptJumpRequest | null) {
  return pending === null ? outcomes : omitKey(outcomes, pending.sourceKey)
}

export const useTranscriptJumpStore = create<TranscriptJumpState>()((set) => ({
  pending: null,
  claimant: null,
  outcomes: {},
  requestJump: (viewer, messageId, sourceKey) => {
    jumpCounter += 1
    set((state) => ({
      pending: { viewer, messageId, sourceKey, nonce: String(jumpCounter) },
      claimant: null,
      outcomes: { ...withoutLooking(state.outcomes, state.pending), [sourceKey]: "looking" },
    }))
  },
  claim: (nonce, viewerId) => set((state) => {
    if (state.pending?.nonce !== nonce || state.claimant !== null) return state
    return { claimant: viewerId }
  }),
  release: (nonce, viewerId) => set((state) => {
    if (state.pending?.nonce !== nonce || state.claimant !== viewerId) return state
    return { claimant: null }
  }),
  abandonUnclaimed: (nonce) => set((state) => {
    if (state.pending?.nonce !== nonce || state.claimant !== null) return state
    return { pending: null, outcomes: withoutLooking(state.outcomes, state.pending) }
  }),
  cancel: (nonce) => set((state) => {
    if (state.pending?.nonce !== nonce) return state
    return { pending: null, claimant: null, outcomes: withoutLooking(state.outcomes, state.pending) }
  }),
  settle: (nonce, outcome) => set((state) => {
    if (state.pending?.nonce !== nonce) return state
    return { pending: null, claimant: null, outcomes: { ...state.outcomes, [state.pending.sourceKey]: outcome } }
  }),
}))
