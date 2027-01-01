import { createFieldStore } from "#client/lib/createFieldStore.ts"
import { DEFAULT_PREVIEW_VIEW, type PreviewView } from "#client/components/messages/file-preview/PreviewViewToggle.tsx"
import type { ShareOutcome } from "#client/components/messages/file-preview/actions.ts"

export const SheetBodyStore = createFieldStore<void, { dy: number; shareOutcome: ShareOutcome | null; view: PreviewView }>(
  "SheetBody",
  () => ({ dy: 0, shareOutcome: null, view: DEFAULT_PREVIEW_VIEW }),
)
