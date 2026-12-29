import { z } from "zod"
import { tool } from "@anthropic-ai/claude-agent-sdk"
import { fail, ok, type KannaSdkToolList } from "#server/kanna-mcp-tool.ts"
import { formatMermaidDefect } from "#shared/mermaid-report.ts"
import { validateMermaid } from "#shared/mermaid-validate.ts"
import type { MermaidParsePort } from "#shared/mermaid-validation.ts"

const VALIDATE_MERMAID_DESCRIPTION =
  "Check that a Mermaid diagram parses BEFORE you put it in a message. Kanna "
  + "renders mermaid inline, so a syntax error reaches the user as a broken "
  + "diagram. Pass the diagram source without the ``` fence; a rejection comes "
  + "back with the offending line, mermaid's own caret excerpt, and what to "
  + "change. Cheap (a few milliseconds) — call it for every diagram you write."

export function buildValidateMermaidToolList(args: {
  chatId: string | null
  parse: MermaidParsePort
}): KannaSdkToolList {
  if (!args.chatId) return []
  const parse = args.parse
  return [
    tool(
      "validate_mermaid",
      VALIDATE_MERMAID_DESCRIPTION,
      {
        source: z
          .string()
          .describe("The complete diagram source, without the surrounding ``` fence."),
      },
      async (input) => {
        const validation = await validateMermaid(parse, input.source)
        if (validation.ok) return ok("VALID")
        return fail(formatMermaidDefect(validation.defect))
      },
    ),
  ]
}
