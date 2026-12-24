import { createFieldStore } from "#client/lib/createFieldStore.ts"

export const DiffFileCardStore = createFieldStore<void, { selectedAttachmentId: string | null }>(
  "DiffFileCard",
  () => ({ selectedAttachmentId: null }),
)
