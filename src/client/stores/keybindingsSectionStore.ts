import { create } from "zustand"

const EMPTY_DRAFTS: Readonly<Record<string, string>> = {}

interface KeybindingsSectionState {
  drafts: Readonly<Record<string, string>>
  saved: Readonly<Record<string, string>>
  error: string | null

  syncSaved: (saved: Readonly<Record<string, string>>) => void
  setDrafts: (drafts: Readonly<Record<string, string>>) => void
  setDraft: (action: string, value: string) => void
  setError: (message: string | null) => void
}

export const useKeybindingsSectionStore = create<KeybindingsSectionState>()((set) => ({
  drafts: EMPTY_DRAFTS,
  saved: EMPTY_DRAFTS,
  error: null,

  syncSaved: (saved) =>
    set((state) => {
      const drafts: Record<string, string> = { ...saved }
      for (const action of Object.keys(saved)) {
        const draft = state.drafts[action]
        if (draft !== undefined && draft !== state.saved[action]) drafts[action] = draft
      }
      return { saved, drafts }
    }),

  setDrafts: (drafts) => set({ drafts }),
  setDraft: (action, value) =>
    set((state) => (state.drafts[action] === value ? state : { drafts: { ...state.drafts, [action]: value } })),
  setError: (error) => set({ error }),
}))
