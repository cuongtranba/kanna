import type { EventStore } from "#server/event-store.ts"
import { createBusTap } from "#server/service-bus/event-store-tap.ts"
import { createInMemoryServiceBus } from "#server/service-bus/in-memory-service-bus.ts"
import type { ServiceBus } from "#server/service-bus/service-bus.ts"

export function createStoreBus(store: Pick<EventStore, "tap" | "getChat">): ServiceBus {
  const bus = createInMemoryServiceBus()
  store.tap = createBusTap(bus, (chatId) => store.getChat(chatId)?.projectId, Date.now)
  return bus
}
