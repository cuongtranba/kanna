import { createFieldStore } from "#client/lib/createFieldStore.ts"

interface HighlightedState {
  source: string
  theme: string
  lang: string
  html: string
}

export const ShikiHtmlStore = createFieldStore<void, { highlighted: HighlightedState | null }>(
  "ShikiHtml",
  () => ({ highlighted: null }),
)
