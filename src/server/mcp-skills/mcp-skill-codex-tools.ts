import { z } from "zod"
import { renderJsonSchema } from "#shared/commands/index.ts"
import type { JsonValue } from "#shared/json.ts"
import {
  READ_RESOURCE_DESCRIPTION,
  READ_RESOURCE_TOOL,
  READ_SKILL_DESCRIPTION,
  READ_SKILL_TOOL,
  readResourceInputSchema,
  readSkillInputSchema,
} from "#shared/mcp-skills/tool-specs.ts"
import type { DynamicToolSpec } from "#server/codex-app-server-protocol.ts"
import type { KannaToolOutcome } from "#server/codex-dynamic-tool-call.ts"
import type { McpSkillTools } from "#server/kanna-mcp-skills.ts"
import type { McpSkillOutcome } from "#server/mcp-skills/mcp-skill-host.ts"

export const MCP_SKILL_TOOL_SPECS: readonly DynamicToolSpec[] = [
  { type: "function", name: READ_SKILL_TOOL, description: READ_SKILL_DESCRIPTION, inputSchema: renderJsonSchema(readSkillInputSchema, "input") },
  { type: "function", name: READ_RESOURCE_TOOL, description: READ_RESOURCE_DESCRIPTION, inputSchema: renderJsonSchema(readResourceInputSchema, "input") },
]

function toOutcome(outcome: McpSkillOutcome): KannaToolOutcome {
  return outcome.ok ? { text: outcome.text, isError: false } : { text: outcome.error, isError: true }
}

export async function callMcpSkillTool(skills: McpSkillTools, tool: string, args: JsonValue): Promise<KannaToolOutcome | null> {
  if (tool !== READ_SKILL_TOOL && tool !== READ_RESOURCE_TOOL) return null
  const parsed = (tool === READ_SKILL_TOOL ? readSkillInputSchema : readResourceInputSchema).safeParse(args)
  if (!parsed.success) return { text: `Invalid arguments: ${z.prettifyError(parsed.error)}`, isError: true }
  const { server, uri } = parsed.data
  return toOutcome(tool === READ_SKILL_TOOL ? await skills.loadSkill(server, uri) : await skills.readResource(server, uri))
}
