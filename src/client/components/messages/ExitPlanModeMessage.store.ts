import type { StateCreator } from "zustand"
import { createScopedStore } from "#client/lib/createScopedStore.tsx"

export interface ExitPlanModeMessageState {
  expanded: boolean
  showEditInput: boolean
  editMessage: string
  answeredElsewhere: boolean
  sendError: string | null

  setExpanded: (expanded: boolean) => void
  setEditMessage: (editMessage: string) => void
  openEdit: () => void
  cancelEdit: () => void
  beginSend: () => void
  markAnsweredElsewhere: () => void
  markSendFailed: (error: string) => void
}

export function createExitPlanModeMessageState(): StateCreator<ExitPlanModeMessageState> {
  return (set) => ({
    expanded: false,
    showEditInput: false,
    editMessage: "",
    answeredElsewhere: false,
    sendError: null,

    setExpanded: (expanded) => set({ expanded }),
    setEditMessage: (editMessage) => set({ editMessage }),

    openEdit: () => set({ showEditInput: true }),

    cancelEdit: () =>
      set((state) =>
        state.showEditInput || state.editMessage !== ""
          ? { showEditInput: false, editMessage: "" }
          : state,
      ),

    beginSend: () => set((state) => (state.sendError === null ? state : { sendError: null })),
    markAnsweredElsewhere: () => set({ answeredElsewhere: true, sendError: null, showEditInput: false }),
    markSendFailed: (error) => set({ sendError: error }),
  })
}

export const ExitPlanModeMessageStore = createScopedStore<void, ExitPlanModeMessageState>(
  "ExitPlanModeMessage",
  createExitPlanModeMessageState,
)
