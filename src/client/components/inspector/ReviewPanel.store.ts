import { createFieldStore } from "#client/lib/createFieldStore.ts"
import type { FileProbeResult } from "#client/api/files.ts"

export const ReviewPanelStore = createFieldStore<void, { probe: FileProbeResult | { kind: "loading" } }>(
  "ReviewPanel",
  () => ({ probe: { kind: "loading" } }),
)
