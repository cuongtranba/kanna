import { renderJsonSchema } from "#shared/commands/index.ts"
import {
  MEMORY_FORGET_DESCRIPTION,
  MEMORY_READ_DESCRIPTION,
  MEMORY_SAVE_DESCRIPTION,
  MEMORY_SEARCH_DESCRIPTION,
  memoryRefInputSchema,
  memoryRefInputShape,
  memorySaveInputSchema,
  memorySaveInputShape,
  memorySearchInputSchema,
  memorySearchInputShape,
} from "#shared/memory/memory.schema.ts"
import {
  MEMORY_FORGET_TOOL,
  MEMORY_READ_TOOL,
  MEMORY_SAVE_TOOL,
  MEMORY_SEARCH_TOOL,
} from "#shared/memory/vocabulary.ts"
import type { DynamicToolSpec } from "#server/codex-app-server-protocol.ts"
import { fail, ok, type KannaToolFactory, type ToolResult } from "#server/kanna-mcp-tool.ts"
import type { MemoryAccess, MemoryToolContext, MemoryToolOutcome } from "#server/memory/memory-access.ts"

export interface MemoryToolBinding {
  access: MemoryAccess
  context: MemoryToolContext
}

export const MEMORY_TOOL_SPECS: readonly DynamicToolSpec[] = [
  { type: "function", name: MEMORY_SAVE_TOOL, description: MEMORY_SAVE_DESCRIPTION, inputSchema: renderJsonSchema(memorySaveInputSchema, "input") },
  { type: "function", name: MEMORY_FORGET_TOOL, description: MEMORY_FORGET_DESCRIPTION, inputSchema: renderJsonSchema(memoryRefInputSchema, "input") },
  { type: "function", name: MEMORY_READ_TOOL, description: MEMORY_READ_DESCRIPTION, inputSchema: renderJsonSchema(memoryRefInputSchema, "input") },
  { type: "function", name: MEMORY_SEARCH_TOOL, description: MEMORY_SEARCH_DESCRIPTION, inputSchema: renderJsonSchema(memorySearchInputSchema, "input") },
]

function toToolResult(outcome: MemoryToolOutcome | null): ToolResult {
  if (outcome === null) return fail("Unknown memory tool.")
  return outcome.isError ? fail(outcome.text) : ok(outcome.text)
}

export function buildMemoryToolList<TTool>(binding: MemoryToolBinding | undefined, tool: KannaToolFactory<TTool>): TTool[] {
  if (!binding || !binding.access.enabled()) return []
  const { access, context } = binding
  const readTools = [
    tool(MEMORY_READ_TOOL, MEMORY_READ_DESCRIPTION, memoryRefInputShape, async (input) =>
      toToolResult(await access.call(context, MEMORY_READ_TOOL, input)),
    ),
    tool(MEMORY_SEARCH_TOOL, MEMORY_SEARCH_DESCRIPTION, memorySearchInputShape, async (input) =>
      toToolResult(await access.call(context, MEMORY_SEARCH_TOOL, input)),
    ),
  ]
  if (!context.writable) return readTools
  return [
    tool(MEMORY_SAVE_TOOL, MEMORY_SAVE_DESCRIPTION, memorySaveInputShape, async (input) =>
      toToolResult(await access.call(context, MEMORY_SAVE_TOOL, input)),
    ),
    tool(MEMORY_FORGET_TOOL, MEMORY_FORGET_DESCRIPTION, memoryRefInputShape, async (input) =>
      toToolResult(await access.call(context, MEMORY_FORGET_TOOL, input)),
    ),
    ...readTools,
  ]
}
