import type { ReactNode } from "react"
import { renderMessageMarkdown as renderShipped } from "#client/components/lexical/markdown/renderMessage.tsx"
import { chatVariant } from "#e2e/research/gpu-rendering/lab/chat/variant.ts"

export { renderMarkdownBlocks, renderMarkdownWithCaret } from "#client/components/lexical/markdown/renderMessage.tsx"

const CACHE_LIMIT = 500
const cache = new Map<string, ReactNode>()

export function renderMessageMarkdown(text: string): ReactNode {
  if (!chatVariant().parseCache) return renderShipped(text)
  const rendered = cache.get(text) ?? renderShipped(text)
  cache.delete(text)
  cache.set(text, rendered)
  const oldest = cache.keys().next().value
  if (cache.size > CACHE_LIMIT && oldest !== undefined) cache.delete(oldest)
  return rendered
}
