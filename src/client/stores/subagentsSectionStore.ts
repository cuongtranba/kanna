import { create } from "zustand"
import type { SubagentInput } from "#shared/types.ts"
import { sectionFormState, type SectionFormState } from "#client/lib/sectionEditing.ts"
import { createDefaultSubagentDraft, type SubagentFieldError } from "#client/lib/subagentDraft.ts"

export interface SubagentFormState {
  draft: SubagentInput
  error: SubagentFieldError | null
  confirmDelete: boolean
}

interface SubagentsSectionState extends SectionFormState<SubagentFormState, SubagentInput> {
  timeoutDraft: string
  loopError: string | null

  patchFormDraft: (patch: Partial<SubagentInput>) => void

  setTimeoutDraft: (draft: string) => void
  setLoopError: (error: string | null) => void
}

export const useSubagentsSectionStore = create<SubagentsSectionState>()((set) => ({
  ...sectionFormState(set, (draft) => ({ draft, error: null, confirmDelete: false }), createDefaultSubagentDraft("claude", undefined)),
  timeoutDraft: "",
  loopError: null,

  patchFormDraft: (patch) =>
    set((state) => ({ editorForm: { ...state.editorForm, draft: { ...state.editorForm.draft, ...patch } } })),

  setTimeoutDraft: (timeoutDraft) => set({ timeoutDraft }),
  setLoopError: (loopError) => set({ loopError }),
}))
