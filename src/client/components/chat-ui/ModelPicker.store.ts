import type { StateCreator } from "zustand"
import { createScopedStore } from "#client/lib/createScopedStore.tsx"

export interface ModelPickerState {
  open: boolean
  query: string

  setQuery: (query: string) => void
  setPopoverOpen: (open: boolean) => void
  closeAndClearQuery: () => void
}

export function createModelPickerState(): StateCreator<ModelPickerState> {
  return (set) => ({
    open: false,
    query: "",

    setQuery: (query) => set({ query }),

    setPopoverOpen: (open) => set(open ? { open: true } : { open: false, query: "" }),

    closeAndClearQuery: () => set({ open: false, query: "" }),
  })
}

export const ModelPickerStore = createScopedStore<void, ModelPickerState>(
  "ModelPicker",
  createModelPickerState,
)
