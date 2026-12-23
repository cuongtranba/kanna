import type { McpHttpHandler, ServerContext } from "@modelcontextprotocol/server"
import {
  EventsError,
  EventsExtension,
  type EventResult,
  type WebhookSendOutcome,
  type WebhookSender,
  type WebhookSubscriptionRecord,
  type WebhookSubscriptionStore,
} from "@modelcontextprotocol/server/ext/events"
import type { z } from "zod"
import { APP_VERSION } from "#shared/branding.ts"
import { toError } from "#shared/errors.ts"
import { isJsonObject, safeJsonParse } from "#shared/json.ts"
import { log } from "#shared/log.ts"
import type { BusEnvelope } from "#shared/service-bus/envelope.ts"
import {
  CHAT_ARGUMENTS,
  CHAT_EVENT,
  CHAT_EVENT_DESCRIPTION,
  CHAT_PAYLOAD,
  CHAT_STATUS_BY_SUBJECT,
  DEFAULT_WEBHOOK_RETRY_DELAYS_MS,
  EVENT_CHECK_INTERVAL_MS,
  EVENT_SUBSCRIPTION_MAX_TTL_MS,
  OPERATION_ARGUMENTS,
  OPERATION_EVENT,
  OPERATION_EVENT_DESCRIPTION,
  OPERATION_PAYLOAD,
} from "#server/remote-mcp/remote-mcp-event-protocol.ts"
import {
  isTerminalOperation,
  parseOperationId,
  TERMINAL_OPERATION_STATUSES,
  type OperationStatus,
  type OperationView,
} from "#server/remote-mcp/remote-mcp-operations.ts"
import type { EgressError, WebhookEgress } from "#server/remote-mcp/webhook-egress.adapter.ts"

export interface RemoteMcpEventsPorts {
  egress: WebhookEgress
  webhookStore: WebhookSubscriptionStore
  enabled: () => boolean
  readOperation: (operationId: string) => OperationView | null
  knowsChat: (chatId: string) => boolean
  retryDelaysMs?: readonly number[]
  checkIntervalMs?: number
}

export interface RemoteMcpEvents {
  extension: EventsExtension
  handleEnvelope(envelope: BusEnvelope): void
  resumeOperationSubscriptions(mcp: Pick<McpHttpHandler, "fetch">): Promise<void>
  stop(): void
}

type OperationPayload = z.input<typeof OPERATION_PAYLOAD>

const UNSEEN = "unseen"
const MODERN_PROTOCOL = "2026-07-28"
const SUBSCRIBE_METHOD = "events/subscribe"
const RESUME_URL = "http://127.0.0.1/mcp"

const SEND_ERRORS: Readonly<Record<EgressError, Extract<WebhookSendOutcome, { error: string }>["error"]>> = {
  destination_not_allowed: "connection_refused",
  connection_refused: "connection_refused",
  timeout: "timeout",
  tls_error: "tls_error",
}

function needsAttention(status: OperationStatus): boolean {
  return status === "input_required" || isTerminalOperation(status)
}

function principalOf(ctx: ServerContext): string | null {
  return ctx.http?.authInfo?.clientId ?? null
}

function report(error: Error) {
  log.warn("[remote-mcp] events", error.message)
}

function webhookSender(ports: RemoteMcpEventsPorts, stopped: AbortSignal): WebhookSender {
  return async (request) => {
    if (stopped.aborted || !ports.enabled()) return { error: "connection_refused" }
    const result = await ports.egress.post({
      url: new URL(request.url),
      headers: request.headers,
      body: request.body,
      signal: AbortSignal.any([request.signal, stopped]),
    })
    return result.ok ? { status: result.status, body: result.body } : { error: SEND_ERRORS[result.error] }
  }
}

function operationEvents(
  ports: RemoteMcpEventsPorts,
  operationId: string,
  cursor: string | null,
  nextPollMs: number,
): EventResult<OperationPayload> {
  const unchanged = { events: [], cursor: cursor ?? UNSEEN, nextPollMs }
  const parsed = parseOperationId(operationId)
  if (cursor === null || parsed === null || TERMINAL_OPERATION_STATUSES.some((status) => status === cursor)) return unchanged
  const view = ports.readOperation(operationId)
  const status: OperationStatus | null = view?.status ?? (cursor === "queued" ? "cancelled" : null)
  if (status === null || status === cursor) return unchanged
  if (!needsAttention(status)) return { events: [], cursor: status, nextPollMs }
  const reason = view === null ? "dequeued" : view.reason
  const updatedAt = new Date(view?.updatedAt ?? Date.now()).toISOString()
  const data: OperationPayload = { operationId, chatId: parsed.chatId, status, ...(reason === undefined ? {} : { reason }), updatedAt }
  const eventId = `${operationId}.${status}.${view === null ? "dequeued" : view.updatedAt}`
  return { events: [{ eventId, ...(view === null ? {} : { timestamp: updatedAt }), data }], cursor: status, nextPollMs }
}

function resumeRequest(record: WebhookSubscriptionRecord): Request {
  const params = {
    name: record.name,
    arguments: record.arguments,
    delivery: { mode: "webhook", url: record.url, secret: record.secret },
    ttlMs: Math.max(1, Math.ceil(record.expiresAt - Date.now())),
    _meta: {
      "io.modelcontextprotocol/protocolVersion": MODERN_PROTOCOL,
      "io.modelcontextprotocol/clientInfo": { name: "kanna-boot", version: APP_VERSION },
      "io.modelcontextprotocol/clientCapabilities": {},
    },
  }
  return new Request(RESUME_URL, {
    method: "POST",
    headers: {
      "content-type": "application/json",
      accept: "application/json, text/event-stream",
      "mcp-method": SUBSCRIBE_METHOD,
      "mcp-name": record.name,
      "mcp-protocol-version": MODERN_PROTOCOL,
    },
    body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: SUBSCRIBE_METHOD, params }),
  })
}

function refusalOf(text: string): string | null {
  const data = text.split("\n").find((line) => line.startsWith("data:"))?.slice("data:".length) ?? text
  const reply = safeJsonParse(data)
  const error = reply !== null && isJsonObject(reply) ? reply.error : undefined
  return error === undefined ? null : JSON.stringify(error)
}

export function createRemoteMcpEvents(ports: RemoteMcpEventsPorts): RemoteMcpEvents {
  const stopper = new AbortController()
  const checkIntervalMs = ports.checkIntervalMs ?? EVENT_CHECK_INTERVAL_MS
  const extension = new EventsExtension({
    getPrincipal: principalOf,
    webhookTtlMs: EVENT_SUBSCRIPTION_MAX_TTL_MS,
    webhookSender: webhookSender(ports, stopper.signal),
    webhookStore: ports.webhookStore,
    webhookRetryDelaysMs: ports.retryDelaysMs ?? DEFAULT_WEBHOOK_RETRY_DELAYS_MS,
    checkIntervalMs,
    defaultNextPollMs: checkIntervalMs,
    onerror: report,
  })

  extension.registerEvent(OPERATION_EVENT, {
    description: OPERATION_EVENT_DESCRIPTION,
    inputSchema: OPERATION_ARGUMENTS,
    payloadSchema: OPERATION_PAYLOAD,
    onSubscribe: (_ctx, { operationId }) => {
      const parsed = parseOperationId(operationId)
      if (parsed === null || !ports.knowsChat(parsed.chatId)) throw new EventsError("invalidParams", "operationId does not name a known operation")
    },
    check: (_ctx, { operationId }, cursor) => {
      if (stopper.signal.aborted) return { events: [], cursor }
      return operationEvents(ports, operationId, cursor, checkIntervalMs)
    },
  })

  const chat = extension.registerEvent(CHAT_EVENT, {
    description: CHAT_EVENT_DESCRIPTION,
    inputSchema: CHAT_ARGUMENTS,
    payloadSchema: CHAT_PAYLOAD,
    emitOnly: true,
    replay: false,
    match: (_ctx, event, args) =>
      (args.chatId === undefined || args.chatId === event.data.chatId) && (args.projectId === undefined || args.projectId === event.data.projectId),
  })

  return {
    extension,

    handleEnvelope(envelope) {
      const status = CHAT_STATUS_BY_SUBJECT.get(envelope.subject)
      const { chatId, projectId } = envelope
      if (stopper.signal.aborted || chatId === undefined || status === undefined) return
      chat
        .emit({
          eventId: envelope.idempotencyKey,
          timestamp: new Date(envelope.ts).toISOString(),
          data: { chatId, ...(projectId === undefined ? {} : { projectId }), status },
        })
        .catch((error) => report(toError(error)))
    },

    async resumeOperationSubscriptions(mcp) {
      const now = Date.now()
      for await (const record of ports.webhookStore.listByName(OPERATION_EVENT)) {
        if (stopper.signal.aborted) return
        if (record.expiresAt <= now) continue
        const response = await mcp.fetch(resumeRequest(record), { authInfo: { token: "", clientId: record.principal, scopes: [] } })
        const refusal = refusalOf(await response.text())
        if (!response.ok || refusal !== null) log.warn("[remote-mcp] stored operation subscription not resumed", record.id, refusal ?? response.status)
      }
    },

    stop() {
      stopper.abort()
    },
  }
}
