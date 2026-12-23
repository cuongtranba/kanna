
import { markdownDoc } from "#shared/structured-doc/markdown.ts"
import type { StructuredDoc } from "#shared/structured-doc/types.ts"

export function resolveStructuredDoc(ext: string): StructuredDoc | null {
  const normalized = ext.toLowerCase().replace(/^\./, "")
  if (normalized === "md" || normalized === "markdown") return markdownDoc
  return null
}
