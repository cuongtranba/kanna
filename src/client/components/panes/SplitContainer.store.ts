import { createScopedStore } from "#client/lib/createScopedStore.tsx"
import type { PaneExtent } from "#client/lib/paneTree/index.ts"

interface SplitFitState {
  extent: PaneExtent | null
  anchors: ReadonlyMap<string, string>
  measureExtent: (width: number, height: number) => void
  rememberAnchors: (anchors: ReadonlyMap<string, string>) => void
}

function sameAnchors(a: ReadonlyMap<string, string>, b: ReadonlyMap<string, string>): boolean {
  return a.size === b.size && [...a].every(([key, value]) => b.get(key) === value)
}

export const SplitFitStore = createScopedStore<void, SplitFitState>(
  "SplitFit",
  () => (set) => ({
    extent: null,
    anchors: new Map(),
    measureExtent: (width, height) =>
      set((state) => {
        if (width <= 0 || height <= 0) return state
        if (state.extent && Math.abs(state.extent.width - width) < 1 && Math.abs(state.extent.height - height) < 1) return state
        return { extent: { width, height } }
      }),
    rememberAnchors: (anchors) =>
      set((state) => (sameAnchors(state.anchors, anchors) ? state : { anchors })),
  }),
)
