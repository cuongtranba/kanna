import { createBusEnvelope } from "#shared/service-bus/envelope.ts"
import { subjectOfSuffix, transcriptBusSubject } from "#shared/service-bus/subjects.ts"
import type { TranscriptEntry } from "#shared/types.ts"
import { toJsonValue } from "#server/json-boundary.ts"
import { storeEventKind, type StoreEvent } from "#server/events.ts"
import { EVENT_ROUTES } from "#server/event-routes.ts"
import type { BusSink } from "#server/service-bus/service-bus.ts"
import {
  storeEventChatId,
  storeEventEntityId,
  storeEventSubject,
  TRANSCRIPT_BUS_KINDS,
} from "#server/service-bus/store-event-subjects.ts"

export interface EventStoreTap {
  onEventApplied(event: StoreEvent): void
  onEntryAppended(chatId: string, entry: TranscriptEntry): void
}

export function createBusTap(
  bus: BusSink,
  getProjectId: (chatId: string) => string | undefined,
  now: () => number,
): EventStoreTap {
  const projectOfChat = (chatId: string | undefined): string | undefined =>
    chatId === undefined ? undefined : getProjectId(chatId)

  return {
    onEventApplied(event) {
      const suffix = storeEventSubject(event)
      if (suffix === null) return
      const kind = storeEventKind(event)
      const chatId = storeEventChatId(event)
      const projectId = "projectId" in event ? event.projectId : projectOfChat(chatId)
      const envelope = createBusEnvelope({
        subject: subjectOfSuffix(suffix),
        ts: now(),
        source: { kind: "store", log: EVENT_ROUTES[kind].log },
        direction: "internal",
        idempotencyKey: `store:${kind}:${storeEventEntityId(event)}:${event.timestamp}`,
        payload: toJsonValue(event),
        ...(chatId === undefined ? {} : { chatId }),
        ...(projectId === undefined ? {} : { projectId }),
      })
      bus.publish(envelope)
    },
    onEntryAppended(chatId, entry) {
      if (!TRANSCRIPT_BUS_KINDS.has(entry.kind)) return
      const projectId = projectOfChat(chatId)
      const envelope = createBusEnvelope({
        subject: transcriptBusSubject(entry.kind),
        ts: now(),
        source: { kind: "transcript", chatId },
        direction: "internal",
        idempotencyKey: `transcript:${chatId}:${entry._id}`,
        chatId,
        payload: toJsonValue(entry),
        ...(projectId === undefined ? {} : { projectId }),
      })
      bus.publish(envelope)
    },
  }
}
