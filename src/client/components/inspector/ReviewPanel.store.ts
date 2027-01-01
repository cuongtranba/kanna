import { createFieldStore } from "#client/lib/createFieldStore.ts"
import { DEFAULT_PREVIEW_VIEW, type PreviewView } from "#client/components/messages/file-preview/PreviewViewToggle.tsx"
import type { FileProbeResult } from "#client/api/files.ts"

export type EditView = "file" | "edit"

export const ReviewPanelStore = createFieldStore<void, { probe: FileProbeResult | { kind: "loading" }; view: PreviewView; editView: EditView }>(
  "ReviewPanel",
  () => ({ probe: { kind: "loading" }, view: DEFAULT_PREVIEW_VIEW, editView: "file" }),
)
