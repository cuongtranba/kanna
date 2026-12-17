import { createScopedStore } from "#client/lib/createScopedStore.tsx"

interface InputPopoverState {
  open: boolean
  setOpen: (open: boolean) => void
}

export const InputPopoverStore = createScopedStore<void, InputPopoverState>(
  "InputPopover",
  () => (set) => ({
    open: false,
    setOpen: (open) => set({ open }),
  }),
)
