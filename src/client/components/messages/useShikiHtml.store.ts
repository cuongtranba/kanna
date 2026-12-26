import { createFieldStore } from "#client/lib/createFieldStore.ts"
import type { HighlightInput } from "#client/lib/highlightSource.ts"

export const ShikiHtmlStore = createFieldStore<void, { highlighted: (HighlightInput & { html: string }) | null }>(
  "ShikiHtml",
  () => ({ highlighted: null }),
)
