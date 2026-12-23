import { z } from "zod"
import { namedBusSubject, type BusSubjectName } from "#shared/service-bus/subjects.ts"
import { OPERATION_REASONS, OPERATION_STATUSES } from "#server/remote-mcp/remote-mcp-operations.ts"

export const OPERATION_EVENT = "kanna.operation.updated"
export const CHAT_EVENT = "kanna.chat.updated"

export const EVENT_SUBSCRIPTION_MAX_TTL_MS = 24 * 60 * 60 * 1000
export const EVENT_CHECK_INTERVAL_MS = 5_000
export const DEFAULT_WEBHOOK_RETRY_DELAYS_MS: readonly number[] = [5_000, 30_000, 120_000, 600_000]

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

export const OPERATION_ARGUMENTS = z.strictObject({ operationId: z.string().min(1) })
export const CHAT_ARGUMENTS = z.strictObject({ chatId: z.string().min(1).optional(), projectId: z.string().min(1).optional() })

export const OPERATION_PAYLOAD = z.object({
  operationId: z.string(),
  chatId: z.string(),
  status: z.enum(OPERATION_STATUSES),
  reason: z.enum(OPERATION_REASONS).optional(),
  updatedAt: z.iso.datetime(),
})
export const CHAT_PAYLOAD = z.object({ chatId: z.string(), projectId: z.string().optional(), status: z.enum(CHAT_EVENT_STATUSES) })

export const OPERATION_EVENT_DESCRIPTION =
  "Fires when one piece of work started by send_message or enqueue_message (identified by its operationId) needs input, completes, fails or is cancelled. "
  + "The payload carries ids and status only; read get_operation or get_chat for details."

export const CHAT_EVENT_DESCRIPTION =
  "Fires when a chat's turn starts, finishes, fails, is cancelled or waits for input. Filter by chatId or projectId, or omit both for every chat. "
  + "The payload carries ids and status only."
