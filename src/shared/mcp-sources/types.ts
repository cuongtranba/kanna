import type { InboundHandler } from "#shared/inbound/handler.ts"
import type { McpSourceAutonomy } from "#shared/inbox/autonomy.ts"
import type { JsonObject, JsonValue } from "#shared/json.ts"
import { clampRounded } from "#shared/numeric.ts"
import { oneOf } from "#shared/vocab.ts"

export const MCP_SOURCE_MODES = ["subscribe", "poll"] as const
export type McpSourceMode = (typeof MCP_SOURCE_MODES)[number]

export const MCP_SOURCE_INTERVAL_MIN_MS = 5000
export const MCP_SOURCE_INTERVAL_MAX_MS = 3_600_000
export const MCP_SOURCE_DEDUPE_KEYS = 256

export interface McpReplyValueMap {
  from: string
  map: JsonObject
  default?: JsonValue
}

export type McpReplyArg = string | McpReplyValueMap

export interface McpSourceReply {
  tool: string
  args: Record<string, McpReplyArg>
  resultIdPath: string
}

export interface McpSourceBase {
  id: string
  name: string
  serverId: string
  enabled: boolean
  threadKeyPath: string
  senderPath: string
  textPath: string
  handler: InboundHandler
  reply: McpSourceReply | null
  autonomy: McpSourceAutonomy
  createdAt: number
  updatedAt: number
}

export interface McpSubscribeSource extends McpSourceBase {
  mode: "subscribe"
  resourceUris: string[]
  itemsPath: string
  itemKeyPath: string | null
  resyncIntervalMs: number | null
}

export interface McpPollSource extends McpSourceBase {
  mode: "poll"
  tool: string
  args: JsonObject
  cursorArg: string
  cursorPath: string
  itemsPath: string
  itemKeyPath: string | null
  intervalMs: number
}

export type McpSource = McpSubscribeSource | McpPollSource

interface McpSourceInputBase {
  name: string
  serverId: string
  enabled?: boolean
  threadKeyPath: string
  senderPath: string
  textPath?: string
  handler: InboundHandler
  reply?: McpSourceReply | null
  autonomy?: Partial<McpSourceAutonomy>
}

export type McpSourceInput =
  | (McpSourceInputBase & {
      mode: "subscribe"
      resourceUris: string[]
      itemsPath?: string
      itemKeyPath?: string | null
      resyncIntervalMs?: number | null
    })
  | (McpSourceInputBase & {
      mode: "poll"
      tool: string
      args: JsonObject
      cursorArg: string
      cursorPath: string
      itemsPath: string
      itemKeyPath: string | null
      intervalMs: number
    })

export type McpSourcePatch = Partial<{
  name: string
  serverId: string
  enabled: boolean
  mode: McpSourceMode
  threadKeyPath: string
  senderPath: string
  textPath: string
  handler: InboundHandler
  reply: McpSourceReply | null
  autonomy: Partial<McpSourceAutonomy>
  resourceUris: string[]
  tool: string
  args: JsonObject
  cursorArg: string
  cursorPath: string
  itemsPath: string
  itemKeyPath: string | null
  intervalMs: number
  resyncIntervalMs: number | null
}>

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
