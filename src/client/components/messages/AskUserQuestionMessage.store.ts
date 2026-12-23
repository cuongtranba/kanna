import type { StateCreator } from "zustand"
import { createScopedStore } from "#client/lib/createScopedStore.tsx"
import type { AskUserQuestionAnswerMap } from "#shared/types.ts"

export interface AskUserQuestionMessageState {
  submittedAnswers: AskUserQuestionAnswerMap | null
  isSubmitted: boolean
  submitError: string | null
  answeredElsewhere: boolean

  markSubmitted: (answers: AskUserQuestionAnswerMap) => void

  markSubmitFailed: (error: string | null) => void

  markAnsweredElsewhere: () => void
}

export interface AskUserQuestionMessageInit {
  savedAnswers: AskUserQuestionAnswerMap | null
  isComplete: boolean
}

export function createAskUserQuestionMessageState(
  { savedAnswers, isComplete }: AskUserQuestionMessageInit,
): StateCreator<AskUserQuestionMessageState> {
  return (set) => ({
    submittedAnswers: savedAnswers ?? null,
    isSubmitted: isComplete,
    submitError: null,
    answeredElsewhere: false,

    markSubmitted: (answers) => set({ submittedAnswers: answers, isSubmitted: true, submitError: null }),

    markSubmitFailed: (error) => set((state) => (
      state.isSubmitted || state.submitError !== error
        ? { isSubmitted: false, submitError: error }
        : state
    )),

    markAnsweredElsewhere: () => set({ submittedAnswers: null, isSubmitted: true, submitError: null, answeredElsewhere: true }),
  })
}

export const AskUserQuestionMessageStore = createScopedStore<
  AskUserQuestionMessageInit,
  AskUserQuestionMessageState
>(
  "AskUserQuestionMessage",
  createAskUserQuestionMessageState,
)
