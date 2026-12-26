import { createScopedStore } from "#client/lib/createScopedStore.tsx"

export interface CronJobRowState {
  editing: boolean
  confirmingRemove: boolean
  openEditor: () => void
  setEditing: (editing: boolean) => void
  askToRemove: () => void
  stopAskingToRemove: () => void
}

export const CronJobRowStore = createScopedStore<void, CronJobRowState>(
  "CronJobRow",
  () => (set) => ({
    editing: false,
    confirmingRemove: false,
    openEditor: () => set({ editing: true }),
    setEditing: (editing) => set({ editing }),
    askToRemove: () => set({ confirmingRemove: true }),
    stopAskingToRemove: () => set({ confirmingRemove: false }),
  }),
)
