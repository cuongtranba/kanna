import { createFieldStore } from "#client/lib/createFieldStore.ts"
import type { ShareOutcome } from "#client/components/messages/file-preview/actions.ts"

export const SheetBodyStore = createFieldStore<void, { dy: number; shareOutcome: ShareOutcome | null }>(
  "SheetBody",
  () => ({ dy: 0, shareOutcome: null }),
)
