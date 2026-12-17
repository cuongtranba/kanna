import type { StateCreator } from "zustand"
import { createScopedStore } from "#client/lib/createScopedStore.tsx"

export interface ExitPlanModeMessageState {
  expanded: boolean
  showEditInput: boolean
  editMessage: string

  setExpanded: (expanded: boolean) => void
  setEditMessage: (editMessage: string) => void
  openEdit: () => void
  cancelEdit: () => void
}

export function createExitPlanModeMessageState(): StateCreator<ExitPlanModeMessageState> {
  return (set) => ({
    expanded: false,
    showEditInput: false,
    editMessage: "",

    setExpanded: (expanded) => set({ expanded }),
    setEditMessage: (editMessage) => set({ editMessage }),

    openEdit: () => set({ showEditInput: true }),

    cancelEdit: () =>
      set((state) =>
        state.showEditInput || state.editMessage !== ""
          ? { showEditInput: false, editMessage: "" }
          : state,
      ),
  })
}

export const ExitPlanModeMessageStore = createScopedStore<void, ExitPlanModeMessageState>(
  "ExitPlanModeMessage",
  createExitPlanModeMessageState,
)
