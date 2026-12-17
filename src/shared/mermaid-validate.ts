
import { extractMermaidFences, type MermaidFence } from "#shared/mermaid-fences.ts"
import { hintForMermaidError } from "#shared/mermaid-hints.ts"
import type { MermaidParsePort, MermaidValidation } from "#shared/mermaid-validation.ts"
import { parseMermaidError } from "#shared/mermaidError.ts"

export interface MermaidFenceValidation {
  fence: MermaidFence
  result: MermaidValidation
}

export async function validateMermaid(
  parse: MermaidParsePort,
  source: string,
): Promise<MermaidValidation> {
  const parsed = await parse(source)
  if (parsed.ok) return { ok: true }

  const detail = parseMermaidError(parsed.raw)
  return { ok: false, defect: { ...detail, hint: hintForMermaidError(source, detail) } }
}

export async function validateMermaidFences(
  parse: MermaidParsePort,
  markdown: string,
): Promise<readonly MermaidFenceValidation[]> {
  return await Promise.all(
    extractMermaidFences(markdown).map(async (fence) => ({
      fence,
      result: await validateMermaid(parse, fence.source),
    })),
  )
}
