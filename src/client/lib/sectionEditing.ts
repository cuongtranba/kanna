export type SectionEditing<CreatePayload extends object = Record<never, never>> =
  | { kind: "list" }
  | ({ kind: "create" } & CreatePayload)
  | { kind: "edit"; id: string }

export const LIST_EDITING: { readonly kind: "list" } = { kind: "list" }

export interface SectionFormState<TForm, TInit, CreatePayload extends object = Record<never, never>> {
  editing: SectionEditing<CreatePayload>
  editorForm: TForm
  setEditing: (editing: SectionEditing<CreatePayload>) => void
  resetEditorForm: (init: TInit) => void
  patchEditorForm: (patch: Partial<TForm>) => void
}

type SectionFormSet<TState> = (update: (state: TState) => Partial<TState>) => void

export function sectionFormState<TForm, TInit, CreatePayload extends object = Record<never, never>>(
  set: SectionFormSet<SectionFormState<TForm, TInit, CreatePayload>>,
  toForm: (init: TInit) => TForm,
  emptyInit: TInit,
): SectionFormState<TForm, TInit, CreatePayload> {
  return {
    editing: LIST_EDITING,
    editorForm: toForm(emptyInit),
    setEditing: (editing) => set(() => ({ editing })),
    resetEditorForm: (init) => set(() => ({ editorForm: toForm(init) })),
    patchEditorForm: (patch) => set((state) => ({ editorForm: { ...state.editorForm, ...patch } })),
  }
}
