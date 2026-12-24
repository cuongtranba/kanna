import { createFieldStore } from "#client/lib/createFieldStore.ts"
import type { FileProbeResult } from "#client/api/files.ts"

export type ProbedFileState = FileProbeResult | { kind: "loading" }

export const ProbedFileCardStore = createFieldStore<void, { probe: ProbedFileState; previewOpen: boolean }>(
  "ProbedFileCard",
  () => ({ probe: { kind: "loading" }, previewOpen: false }),
)
