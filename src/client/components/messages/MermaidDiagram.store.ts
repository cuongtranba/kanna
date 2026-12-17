import { createScopedStore } from "#client/lib/createScopedStore.tsx"
import type { MermaidRepair } from "#shared/mermaidRepair.ts"

type RenderState =
  | { status: "loading" }
  | { status: "ready"; svg: string; repairs: readonly MermaidRepair[] }
  | { status: "error"; message?: string; kind?: "stale-chunk" }

interface MermaidDiagramState {
  renderState: RenderState
  showSource: boolean
  zoomOpen: boolean
  setRenderState: (renderState: RenderState) => void
  setShowSource: (showSource: boolean) => void
  setZoomOpen: (zoomOpen: boolean) => void
}

export const MermaidDiagramStore = createScopedStore<void, MermaidDiagramState>(
  "MermaidDiagram",
  () => (set) => ({
    renderState: { status: "loading" },
    showSource: false,
    zoomOpen: false,
    setRenderState: (renderState) => set({ renderState }),
    setShowSource: (showSource) => set({ showSource }),
    setZoomOpen: (zoomOpen) => set({ zoomOpen }),
  }),
)
