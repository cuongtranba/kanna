import type { InboxEvent } from "#shared/inbox/events.ts"
import type { BusEnvelope } from "#shared/service-bus/envelope.ts"
import { InboxRegistry, type InboxLogPort } from "#server/inbox/inbox-registry.ts"
import { createInMemoryServiceBus } from "#server/service-bus/in-memory-service-bus.ts"
import type { ServiceBus } from "#server/service-bus/service-bus.ts"
import { INBOX_SUBJECT_PATTERN, namedBusSubject } from "#shared/service-bus/subjects.ts"
import { createBusEnvelope } from "#shared/service-bus/envelope.ts"

export function createMemoryInboxLog(): InboxLogPort & { events: InboxEvent[]; rewrites: number } {
  const port = {
    events: [] as InboxEvent[],
    rewrites: 0,
    async append(event: InboxEvent) {
      port.events.push(event)
    },
    async readAll() {
      return [...port.events]
    },
    async rewrite(events: readonly InboxEvent[]) {
      port.rewrites += 1
      port.events = [...events]
    },
  }
  return port
}

export async function createInboxHarness(options: { now?: () => number; log?: ReturnType<typeof createMemoryInboxLog>; bus?: ServiceBus } = {}) {
  const log = options.log ?? createMemoryInboxLog()
  const bus = options.bus ?? createInMemoryServiceBus()
  const inbox = new InboxRegistry(log, bus, options.now)
  await inbox.initialize()
  const published: BusEnvelope[] = []
  bus.subscribe(INBOX_SUBJECT_PATTERN, (envelope) => published.push(envelope))
  return { inbox, bus, log, published }
}

export function publishHarnessProblem(bus: ServiceBus, chatId: string, summary = "reports/q3.csv does not exist"): void {
  bus.publish(createBusEnvelope({
    subject: namedBusSubject("harnessProblem"),
    ts: Date.now(),
    source: { kind: "store", log: "chats" },
    direction: "internal",
    idempotencyKey: `harness-problem:${chatId}:${summary}`,
    chatId,
    payload: { problemKind: "missing_file", summary },
  }))
}
