import { createFieldStore } from "#client/lib/createFieldStore.ts"

export const UserMessageStore = createFieldStore<void, { selectedAttachmentId: string | null }>(
  "UserMessage",
  () => ({ selectedAttachmentId: null }),
)
