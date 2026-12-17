import { ProtocolError } from "@modelcontextprotocol/server"
import { createHash } from "node:crypto"
import { z } from "zod"
import { canonicalArgsHash } from "#server/canonical-args.ts"
import { renderJsonSchema } from "#shared/commands/index.ts"
import type { JsonObject } from "#shared/json.ts"
import { namedBusSubject, type BusSubjectName } from "#shared/service-bus/subjects.ts"
import { OPERATION_REASONS, OPERATION_STATUSES } from "#server/remote-mcp/remote-mcp-operations.ts"

export const OPERATION_EVENT = "kanna.operation.updated"
export const CHAT_EVENT = "kanna.chat.updated"
export const EVENTS_EXTENSION_KEY = "io.modelcontextprotocol/events"

export const EVENT_ERROR_CODES = {
  invalidParams: -32602,
  notFound: -32023,
  forbidden: -32024,
  unsupported: -32026,
  callbackEndpoint: -32015,
} as const

export const EVENT_SUBSCRIPTION_MIN_TTL_MS = 60_000
export const EVENT_SUBSCRIPTION_MAX_TTL_MS = 24 * 60 * 60 * 1000
export const CALLBACK_VERIFICATION_REUSE_MS = 60 * 60 * 1000
export const PREVIOUS_SECRET_GRACE_MS = 60 * 60 * 1000

const MAX_CALLBACK_URL_CHARS = 2048
const SUBSCRIPTION_ID_HEX_CHARS = 24

export const CHAT_EVENT_STATUSES = ["working", "completed", "failed", "cancelled", "input_required"] as const

export type ChatEventStatus = (typeof CHAT_EVENT_STATUSES)[number]

const CHAT_STATUS_SUBJECTS: ReadonlyArray<readonly [BusSubjectName, ChatEventStatus]> = [
  ["turnStarted", "working"],
  ["turnFinished", "completed"],
  ["turnFailed", "failed"],
  ["turnCancelled", "cancelled"],
  ["chatToolPending", "input_required"],
]

export const CHAT_STATUS_BY_SUBJECT: ReadonlyMap<string, ChatEventStatus> = new Map(
  CHAT_STATUS_SUBJECTS.map(([name, status]) => [namedBusSubject(name), status]),
)

const OPERATION_ARGUMENTS = z.strictObject({ operationId: z.string().min(1) })
const CHAT_ARGUMENTS = z.strictObject({ chatId: z.string().min(1).optional(), projectId: z.string().min(1).optional() })

const OPERATION_PAYLOAD = z.object({
  operationId: z.string(),
  chatId: z.string(),
  status: z.enum(OPERATION_STATUSES),
  reason: z.enum(OPERATION_REASONS).optional(),
  updatedAt: z.iso.datetime(),
})
const CHAT_PAYLOAD = z.object({ chatId: z.string(), projectId: z.string().optional(), status: z.enum(CHAT_EVENT_STATUSES) })

export interface EventDefinition {
  name: string
  description: string
  arguments: z.ZodType
  payload: z.ZodType
}

const EVENT_DEFINITIONS: readonly EventDefinition[] = [
  {
    name: OPERATION_EVENT,
    description:
      "Fires when one piece of work started by send_message or enqueue_message (identified by its operationId) needs input, completes, fails or is cancelled. "
      + "The payload carries ids and status only; read get_operation or get_chat for details.",
    arguments: OPERATION_ARGUMENTS,
    payload: OPERATION_PAYLOAD,
  },
  {
    name: CHAT_EVENT,
    description:
      "Fires when a chat's turn starts, finishes, fails, is cancelled or waits for input. Filter by chatId or projectId, or omit both for every chat. "
      + "The payload carries ids and status only.",
    arguments: CHAT_ARGUMENTS,
    payload: CHAT_PAYLOAD,
  },
]

export function findEventDefinition(name: string): EventDefinition | null {
  return EVENT_DEFINITIONS.find((definition) => definition.name === name) ?? null
}

export function listedEvents(): JsonObject[] {
  return EVENT_DEFINITIONS.map((definition) => ({
    name: definition.name,
    description: definition.description,
    delivery: ["webhook"],
    inputSchema: renderJsonSchema(definition.arguments, "input"),
    payloadSchema: renderJsonSchema(definition.payload, "output"),
  }))
}

export function eventError(kind: keyof typeof EVENT_ERROR_CODES, message: string, data?: JsonObject): ProtocolError {
  return new ProtocolError(EVENT_ERROR_CODES[kind], message, data)
}

export function subscriptionTtlMs(requested: number | null | undefined): number {
  if (typeof requested !== "number" || !Number.isFinite(requested)) return EVENT_SUBSCRIPTION_MAX_TTL_MS
  return Math.min(EVENT_SUBSCRIPTION_MAX_TTL_MS, Math.max(EVENT_SUBSCRIPTION_MIN_TTL_MS, requested))
}

export function isCallbackUrl(value: string): boolean {
  if (value.length > MAX_CALLBACK_URL_CHARS || value.includes("#") || !URL.canParse(value)) return false
  const url = new URL(value)
  return url.protocol === "https:" && url.username === "" && url.password === ""
}

export function subscriptionIdOf(principal: string, url: string, name: string, args: JsonObject): string {
  const digest = createHash("sha256").update(`${principal}\0${url}\0${name}\0${canonicalArgsHash(args)}`).digest("hex")
  return `sub_${digest.slice(0, SUBSCRIPTION_ID_HEX_CHARS)}`
}
