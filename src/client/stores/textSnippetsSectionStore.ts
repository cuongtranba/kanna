import { create } from "zustand"
import { sectionFormState, type SectionFormState } from "#client/lib/sectionEditing.ts"

interface SnippetDraft {
  shortcut: string
  expansion: string
}

export interface SnippetEditorFormState extends SnippetDraft {
  error: string | null
}

export const useTextSnippetsSectionStore = create<SectionFormState<SnippetEditorFormState, SnippetDraft>>()((set) =>
  sectionFormState(set, ({ shortcut, expansion }) => ({ shortcut, expansion, error: null }), { shortcut: "", expansion: "" }),
)
