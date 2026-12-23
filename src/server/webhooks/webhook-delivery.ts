import type { InboundHandler } from "#shared/inbound/handler.ts"
import type { WebhookConfig } from "#shared/webhooks/types.ts"
import { jsonText, resolveJsonPath, type JsonValue } from "#shared/json.ts"
import type { InboxRegistry } from "#server/inbox/inbox-registry.ts"
import {
  deliverInbound,
  type InboundDeliveryAgent,
  type InboundDeliveryStore,
} from "#server/inbound/deliver-inbound.ts"
import type { BusSink } from "#server/service-bus/service-bus.ts"

export type WebhookDeliveryStore = InboundDeliveryStore
export type WebhookDeliveryAgent = InboundDeliveryAgent

export type WebhookDeliveryResult = { ok: true; chatId: string } | { ok: false; detail: string }

export function webhookHandler(hook: WebhookConfig): InboundHandler {
  return {
    mode: hook.mode,
    template: hook.template,
    replyHint: hook.replyHint ?? "",
    pushEnabled: true,
    ...(hook.handling === "task" ? { handling: hook.handling } : {}),
    ...(hook.chatId ? { chatId: hook.chatId } : {}),
    ...(hook.projectId ? { projectId: hook.projectId } : {}),
    ...(hook.provider && hook.model ? { provider: hook.provider, model: hook.model } : {}),
  }
}

function pathValue(body: JsonValue, path: string | undefined): string | null {
  if (!path) return null
  const text = jsonText(resolveJsonPath(body, path)).trim()
  return text.length > 0 ? text : null
}

export async function deliverWebhook(
  store: WebhookDeliveryStore,
  agent: WebhookDeliveryAgent,
  bus: BusSink,
  inbox: InboxRegistry,
  hook: WebhookConfig,
  deliveryId: string,
  body: JsonValue,
  at: number,
): Promise<WebhookDeliveryResult> {
  const result = await deliverInbound(store, agent, bus, inbox, {
    source: { kind: "webhook", hookId: hook.id, hookName: hook.name },
    sourceName: hook.name,
    handler: webhookHandler(hook),
    deliveryId,
    body,
    threadKey: pathValue(body, hook.threadKeyPath) ?? deliveryId,
    sender: pathValue(body, hook.senderPath) ?? hook.name,
    at,
  })
  if (!result.ok) return result
  return { ok: true, chatId: result.chatId ?? "" }
}
