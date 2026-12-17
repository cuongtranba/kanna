import type { InboxRegistry } from "#server/inbox/inbox-registry.ts"
import type { ServiceBus } from "#server/service-bus/service-bus.ts"
import { createFileWebhookStore } from "./webhook-store.adapter"
import type { WebhookDeliveryAgent, WebhookDeliveryStore } from "./webhook-delivery"
import { WebhookRegistry } from "./webhook-registry"
import { WebhookService } from "./webhook-service"

export async function createWebhookService(
  dataDir: string,
  store: WebhookDeliveryStore,
  agent: WebhookDeliveryAgent,
  bus: ServiceBus,
  inbox: InboxRegistry,
  enabled: boolean,
): Promise<WebhookService> {
  const registry = new WebhookRegistry(createFileWebhookStore(dataDir))
  await registry.initialize()
  return new WebhookService(registry, store, agent, bus, inbox, enabled)
}
