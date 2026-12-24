import { create } from "zustand"
import type { ClaudeReasoningEffort, CustomModelProvider } from "#shared/types.ts"
import { sectionFormState, type SectionEditing, type SectionFormState } from "#client/lib/sectionEditing.ts"

type ModelsCreatePayload = { provider: CustomModelProvider }

export type ModelsEditingState = SectionEditing<ModelsCreatePayload>

export interface ModelEditorDraft {
  id: string
  label: string
  modelProvider: CustomModelProvider
  supportedEfforts: readonly ClaudeReasoningEffort[]
  offersOneMillionContext: boolean
}

export interface ModelEditorFormState extends ModelEditorDraft {
  error: string | null
}

const EMPTY_DRAFT: ModelEditorDraft = {
  id: "",
  label: "",
  modelProvider: "claude",
  supportedEfforts: [],
  offersOneMillionContext: false,
}

interface ModelsSectionState extends SectionFormState<ModelEditorFormState, ModelEditorDraft, ModelsCreatePayload> {
  toggleSupportedEffort: (effortId: ClaudeReasoningEffort) => void
  toggleOneMillionContext: () => void
}

export const useModelsSectionStore = create<ModelsSectionState>()((set) => ({
  ...sectionFormState(set, (draft) => ({ ...draft, error: null }), EMPTY_DRAFT),

  toggleSupportedEffort: (effortId) =>
    set((state) => {
      const current = state.editorForm.supportedEfforts
      const next = current.includes(effortId)
        ? current.filter((id) => id !== effortId)
        : [...current, effortId]
      return { editorForm: { ...state.editorForm, supportedEfforts: next } }
    }),

  toggleOneMillionContext: () =>
    set((state) => ({
      editorForm: {
        ...state.editorForm,
        offersOneMillionContext: !state.editorForm.offersOneMillionContext,
      },
    })),
}))
