import { EventStore } from "#server/event-store.ts"
import { InMemoryStorageBackend } from "#server/test-helpers/in-memory-storage.ts"
import { InboxRegistry } from "#server/inbox/inbox-registry.ts"
import { createInMemoryServiceBus } from "#server/service-bus/in-memory-service-bus.ts"
import { createMemoryInboxLog } from "#server/test-helpers/inbox-harness.ts"
import { WebhookRegistry, type StoredWebhook, type WebhookStorePort } from "#server/webhooks/webhook-registry.ts"
import { WebhookService } from "#server/webhooks/webhook-service.ts"
import type { WebhookDeliveryAgent } from "#server/webhooks/webhook-delivery.ts"
import { createBusTap } from "#server/service-bus/event-store-tap.ts"

export function createMemoryWebhookStore(): WebhookStorePort & { saved: StoredWebhook[] } {
  const port = {
    saved: [] as StoredWebhook[],
    async load() {
      return port.saved
    },
    async save(hooks: readonly StoredWebhook[]) {
      port.saved = [...hooks]
    },
  }
  return port
}

export async function createWebhookHarness(options: { enabled?: boolean; now?: () => number; tapStore?: boolean } = {}) {
  const store = new EventStore("/virtual-webhooks", new InMemoryStorageBackend(), undefined, () => null)
  await store.initialize()
  const project = await store.openProject("/tmp/webhook-project", "Webhook Project")
  const chat = await store.createChat(project.id)
  const startedChats: string[] = []
  const agent: WebhookDeliveryAgent = {
    enqueueMessage: async (chatId, content, attachments, sendOptions) =>
      store.enqueueMessage(chatId, {
        content,
        attachments,
        autoContinue: sendOptions?.autoContinue,
        provider: sendOptions?.provider,
        model: sendOptions?.model,
      }),
    maybeStartNextQueuedMessage: async (chatId) => {
      startedChats.push(chatId)
      return false
    },
    emitStateChange: () => {},
  }
  const bus = createInMemoryServiceBus()
  if (options.tapStore) store.tap = createBusTap(bus, (chatId) => store.getChat(chatId)?.projectId, options.now ?? Date.now)
  const inbox = new InboxRegistry(createMemoryInboxLog(), bus, options.now)
  await inbox.initialize()
  const registry = new WebhookRegistry(createMemoryWebhookStore(), options.now)
  const service = new WebhookService(registry, store, agent, bus, inbox, options.enabled ?? true, options.now)
  return { store, project, chat, agent, registry, service, startedChats, bus, inbox }
}
