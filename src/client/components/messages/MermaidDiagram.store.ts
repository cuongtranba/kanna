import { createFieldStore } from "#client/lib/createFieldStore.ts"
import type { MermaidRepair } from "#shared/mermaidRepair.ts"

type RenderState =
  | { status: "loading" }
  | { status: "ready"; svg: string; repairs: readonly MermaidRepair[] }
  | { status: "error"; message?: string; kind?: "stale-chunk" }

export const MermaidDiagramStore = createFieldStore<void, { renderState: RenderState; showSource: boolean; zoomOpen: boolean }>(
  "MermaidDiagram",
  () => ({ renderState: { status: "loading" }, showSource: false, zoomOpen: false }),
)
