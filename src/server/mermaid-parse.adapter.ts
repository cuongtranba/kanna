import { createLazyLoader } from "#shared/lazyModule.ts"
import type { MermaidParsePort, MermaidParseResult } from "#shared/mermaid-validation.ts"

const loadMermaid = createLazyLoader(async () => {
  const mermaid = (await import("mermaid")).default
  mermaid.initialize({ startOnLoad: false, securityLevel: "strict" })
  return mermaid
})

export const parseMermaid: MermaidParsePort = async (source): Promise<MermaidParseResult> => {
  const mermaid = await loadMermaid()
  try {
    await mermaid.parse(source)
    return { ok: true }
  } catch (error) {
    return { ok: false, raw: error instanceof Error ? error.message : String(error) }
  }
}
