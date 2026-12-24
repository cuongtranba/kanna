import type { InboxRegistry } from "#server/inbox/inbox-registry.ts"
import type { ServiceBus } from "#server/service-bus/service-bus.ts"
import { createFileWebhookStore } from "#server/webhooks/webhook-store.adapter.ts"
import type { InboundDeliveryAgent, InboundDeliveryStore } from "#server/inbound/deliver-inbound.ts"
import { WebhookRegistry } from "#server/webhooks/webhook-registry.ts"
import { WebhookService } from "#server/webhooks/webhook-service.ts"

export async function createWebhookService(
  dataDir: string,
  store: InboundDeliveryStore,
  agent: InboundDeliveryAgent,
  bus: ServiceBus,
  inbox: InboxRegistry,
  enabled: boolean,
): Promise<WebhookService> {
  const registry = new WebhookRegistry(createFileWebhookStore(dataDir))
  await registry.initialize()
  return new WebhookService(registry, store, agent, bus, inbox, enabled)
}
