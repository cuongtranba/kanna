import { createFieldStore } from "#client/lib/createFieldStore.ts"

export const TranscriptActionCardStore = createFieldStore<void, { busyId: string | null; actionError: string | null }>(
  "TranscriptActionCard",
  () => ({ busyId: null, actionError: null }),
)
