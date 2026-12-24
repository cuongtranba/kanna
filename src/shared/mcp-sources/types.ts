import type { z } from "zod"
import type {
  mcpSourceInputSchema,
  mcpSourcePatchSchema,
  mcpSourceReplySchema,
  mcpSourceSchema,
} from "#shared/mcp-sources/types.schema.ts"
import type { JsonValue } from "#shared/json.ts"
import { clampRounded } from "#shared/numeric.ts"
import { oneOf } from "#shared/vocab.ts"

export const MCP_SOURCE_MODES = ["subscribe", "poll"] as const
export type McpSourceMode = (typeof MCP_SOURCE_MODES)[number]

export const MCP_SOURCE_INTERVAL_MIN_MS = 5000
export const MCP_SOURCE_INTERVAL_MAX_MS = 3_600_000
export const MCP_SOURCE_DEDUPE_KEYS = 256

export type McpReplyValueMap = Exclude<McpReplyArg, string>

export type McpReplyArg = McpSourceReply["args"][string]

export type McpSourceReply = z.output<typeof mcpSourceReplySchema>

export type McpSubscribeSource = Extract<McpSource, { mode: "subscribe" }>

export type McpPollSource = Extract<McpSource, { mode: "poll" }>

export type McpSource = z.output<typeof mcpSourceSchema>

export type McpSourceInput = z.output<typeof mcpSourceInputSchema>

export type McpSourcePatch = z.output<typeof mcpSourcePatchSchema>

export type McpSourceState = "disabled" | "connecting" | "listening" | "polling" | "backoff" | "error"

export interface McpSourceStatus {
  id: string
  state: McpSourceState
  lastError: string | null
  lastItemAt: number | null
  itemCount: number
  honoredUris?: string[]
  cursor?: JsonValue
  nextAt?: number
}

export interface McpSourcesSnapshot {
  sources: McpSourceStatus[]
}

export const isMcpSourceMode = oneOf(MCP_SOURCE_MODES)

export function clampMcpSourceInterval(intervalMs: number): number {
  return clampRounded(
    intervalMs,
    { min: MCP_SOURCE_INTERVAL_MIN_MS, max: MCP_SOURCE_INTERVAL_MAX_MS },
    MCP_SOURCE_INTERVAL_MIN_MS,
  )
}
