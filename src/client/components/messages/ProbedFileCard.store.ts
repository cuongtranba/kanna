import { createScopedStore } from "#client/lib/createScopedStore.tsx"
import type { FileProbeResult } from "#client/api/files.ts"

export type ProbedFileState = FileProbeResult | { kind: "loading" }

interface ProbedFileCardState {
  probe: ProbedFileState
  previewOpen: boolean
  setProbe: (probe: ProbedFileState) => void
  setPreviewOpen: (previewOpen: boolean) => void
}

export const ProbedFileCardStore = createScopedStore<void, ProbedFileCardState>(
  "ProbedFileCard",
  () => (set) => ({
    probe: { kind: "loading" },
    previewOpen: false,
    setProbe: (probe) => set({ probe }),
    setPreviewOpen: (previewOpen) => set({ previewOpen }),
  }),
)
