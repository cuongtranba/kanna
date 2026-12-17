import type { McpServer } from "@modelcontextprotocol/server"
import { z } from "zod"
import { EVENT_ARGUMENTS } from "#server/remote-mcp/remote-mcp-event-subscription-record.ts"
import { parseOperationId } from "#server/remote-mcp/remote-mcp-operations.ts"
import {
  OPERATION_EVENT,
  eventError,
  findEventDefinition,
  isCallbackUrl,
  listedEvents,
  subscriptionTtlMs,
} from "#server/remote-mcp/remote-mcp-event-protocol.ts"
import type { RemoteMcpHost } from "#server/remote-mcp/remote-mcp-server.ts"
import { decodeWebhookSecret } from "#server/remote-mcp/remote-mcp-webhook-post.ts"

type EventMethodsHost = Pick<RemoteMcpHost, "authInfo" | "store" | "eventDelivery">

const ARGUMENTS = EVENT_ARGUMENTS.default({})

const LIST_PARAMS = z.looseObject({}).optional()

const SUBSCRIBE_PARAMS = z.object({
  name: z.string(),
  arguments: ARGUMENTS,
  delivery: z.object({ mode: z.string(), url: z.string(), secret: z.string() }),
  cursor: z.string().nullish(),
  ttlMs: z.number().nullish(),
})

const UNSUBSCRIBE_PARAMS = z.object({
  name: z.string(),
  arguments: ARGUMENTS,
  delivery: z.object({ url: z.string() }),
})

export function registerEventMethods(server: McpServer, host: EventMethodsHost): void {
  const methods = server.server

  methods.setRequestHandler("events/list", { params: LIST_PARAMS }, async () => ({ events: listedEvents() }))

  methods.setRequestHandler("events/subscribe", { params: SUBSCRIBE_PARAMS }, async (params) => {
    const principal = host.authInfo?.clientId
    if (principal === undefined || principal === "") throw eventError("forbidden", "Events require an authenticated client")
    const definition = findEventDefinition(params.name)
    if (definition === null) throw eventError("notFound", `Unknown event ${params.name}`, { kind: "event" })
    if (!definition.arguments.safeParse(params.arguments).success) throw eventError("invalidParams", `Invalid arguments for ${params.name}`)
    if (definition.name === OPERATION_EVENT) {
      const operationId = params.arguments.operationId
      const parsed = typeof operationId === "string" ? parseOperationId(operationId) : null
      if (parsed === null || host.store.getChat(parsed.chatId) === null) throw eventError("invalidParams", "operationId does not name a known operation")
    }
    const { mode, url, secret } = params.delivery
    if (mode !== "webhook") throw eventError("unsupported", "Only webhook delivery is supported", { feature: "deliveryMode" })
    if (!isCallbackUrl(url)) throw eventError("invalidParams", "delivery.url must be an absolute https URL without credentials or a fragment")
    if (decodeWebhookSecret(secret) === null) throw eventError("invalidParams", "delivery.secret must be whsec_ followed by 24 to 64 base64 bytes")
    const outcome = await host.eventDelivery.subscribe({
      principal,
      name: params.name,
      arguments: params.arguments,
      url,
      secret,
      ttlMs: subscriptionTtlMs(params.ttlMs),
    })
    if (!outcome.ok) throw eventError("callbackEndpoint", "The callback endpoint did not accept the verification request", { reason: outcome.reason })
    return { id: outcome.id, refreshBefore: new Date(outcome.refreshBefore).toISOString(), cursor: null, truncated: false }
  })

  methods.setRequestHandler("events/unsubscribe", { params: UNSUBSCRIBE_PARAMS }, async (params) => {
    const principal = host.authInfo?.clientId
    if (principal !== undefined) {
      await host.eventDelivery.unsubscribe({ principal, name: params.name, arguments: params.arguments, url: params.delivery.url })
    }
    return {}
  })
}
