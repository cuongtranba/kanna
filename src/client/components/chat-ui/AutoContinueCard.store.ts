import { createFieldStore } from "#client/lib/createFieldStore.ts"

export const AutoContinueCardStore = createFieldStore<string, { draft: string; editing: boolean }>(
  "AutoContinueCard",
  (draft) => ({ draft, editing: false }),
)
