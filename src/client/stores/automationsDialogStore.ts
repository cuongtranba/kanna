import { create } from "zustand"

export type AutomationsFocusReturn = "opener" | "drawer-opener"

interface AutomationsDialogState {
  open: boolean
  focusReturn: AutomationsFocusReturn
  openDialog: (focusReturn: AutomationsFocusReturn) => void
  closeDialog: () => void
}

export const useAutomationsDialogStore = create<AutomationsDialogState>()((set) => ({
  open: false,
  focusReturn: "opener",
  openDialog: (focusReturn) => set({ open: true, focusReturn }),
  closeDialog: () => set({ open: false }),
}))
