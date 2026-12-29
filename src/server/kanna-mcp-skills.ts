import {
  READ_RESOURCE_DESCRIPTION,
  READ_RESOURCE_TOOL,
  READ_SKILL_DESCRIPTION,
  READ_SKILL_TOOL,
  SEARCH_SKILLS_DESCRIPTION,
  SEARCH_SKILLS_TOOL,
  readResourceInputShape,
  readSkillInputShape,
  searchSkillsInputShape,
} from "#shared/mcp-skills/tool-specs.ts"
import { fail, ok, type KannaToolFactory, type ToolResult } from "#server/kanna-mcp-tool.ts"
import type { McpSkillHost, McpSkillOutcome } from "#server/mcp-skills/mcp-skill-host.ts"

export type McpSkillTools = Pick<McpSkillHost, "loadSkill" | "readResource" | "search">

function toToolResult(outcome: McpSkillOutcome): ToolResult {
  return outcome.ok ? ok(outcome.text) : fail(outcome.error)
}

export function buildMcpSkillToolList<TTool>(skills: McpSkillTools | undefined, tool: KannaToolFactory<TTool>): TTool[] {
  if (!skills) return []
  return [
    tool(SEARCH_SKILLS_TOOL, SEARCH_SKILLS_DESCRIPTION, searchSkillsInputShape, async (input) =>
      toToolResult(await skills.search(input.query)),
    ),
    tool(READ_SKILL_TOOL, READ_SKILL_DESCRIPTION, readSkillInputShape, async (input) =>
      toToolResult(await skills.loadSkill(input.server, input.uri)),
    ),
    tool(READ_RESOURCE_TOOL, READ_RESOURCE_DESCRIPTION, readResourceInputShape, async (input) =>
      toToolResult(await skills.readResource(input.server, input.uri)),
    ),
  ]
}
