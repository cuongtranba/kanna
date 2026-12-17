import type { AgentProvider, NormalizedToolCall, TranscriptEntry } from "#shared/types.ts"
import { KANNA_MCP_SERVER_NAME } from "#shared/tools.ts"
import { recordHistogram, TOOL_CALL_DURATION_MS } from "#server/observability.ts"

type ToolCallOutcome = "ok" | "error" | "unfinished"

interface PendingToolCall {
  startedAt: number
  tool: string
}

interface ToolCallMeterScope {
  provider: AgentProvider
  scope: "chat" | "subagent"
}

const OTHER_MCP_TOOL_LABEL = "mcp"

function toolLabel(tool: NormalizedToolCall): string {
  if (tool.toolKind !== "mcp_generic") return tool.toolKind
  return tool.input.server === KANNA_MCP_SERVER_NAME ? tool.toolName : OTHER_MCP_TOOL_LABEL
}

export class ToolCallMeter {
  private readonly pending = new Map<string, PendingToolCall>()
  private readonly scope: ToolCallMeterScope

  constructor(scope: ToolCallMeterScope) {
    this.scope = scope
  }

  observe(entry: TranscriptEntry): void {
    if (entry.kind === "tool_call") {
      this.pending.set(entry.tool.toolId, { startedAt: entry.createdAt, tool: toolLabel(entry.tool) })
      return
    }
    if (entry.kind === "tool_result") {
      const call = this.pending.get(entry.toolId)
      if (!call) return
      this.pending.delete(entry.toolId)
      this.record(call, entry.createdAt, entry.isError ? "error" : "ok")
      return
    }
    if (entry.kind === "result") {
      for (const call of this.pending.values()) this.record(call, entry.createdAt, "unfinished")
      this.pending.clear()
    }
  }

  private record(call: PendingToolCall, endedAt: number, outcome: ToolCallOutcome): void {
    recordHistogram(TOOL_CALL_DURATION_MS, Math.max(0, endedAt - call.startedAt), {
      provider: this.scope.provider,
      scope: this.scope.scope,
      tool: call.tool,
      outcome,
    })
  }
}
