import { createScopedStore } from "#client/lib/createScopedStore.tsx"
import type { OpenAppTarget } from "#client/components/open-external-menu.tsx"

interface OpenExternalSelectState {
  lastTarget: OpenAppTarget
  setLastTarget: (target: OpenAppTarget) => void
}

export const OpenExternalSelectStore = createScopedStore<{ initialTarget: OpenAppTarget }, OpenExternalSelectState>(
  "OpenExternalSelect",
  ({ initialTarget }) => (set) => ({
    lastTarget: initialTarget,
    setLastTarget: (lastTarget) => set({ lastTarget }),
  }),
)
