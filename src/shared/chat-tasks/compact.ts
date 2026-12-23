import { deriveChatTasks } from "#shared/chat-tasks/read-model.ts"
import {
  MAX_LEGACY_CHAT_TASK_NOTES,
  MAX_NATIVE_TASKS_PER_CHAT,
  isNativeTaskEvent,
  type ChatTaskEvent,
  type LegacyChatTaskEvent,
  type LegacyTasksDismissedEvent,
  type NativeTaskEvent,
} from "#shared/chat-tasks/types.ts"

function nativeIdsOf(event: NativeTaskEvent): readonly string[] {
  if (event.type === "native_task_list_reset") return []
  return event.type === "native_task_listed" ? event.rows.map((row) => row.nativeId) : [event.nativeId]
}

function evictableNativeIds(chatId: string, events: readonly ChatTaskEvent[]): ReadonlySet<string> {
  const projection = deriveChatTasks(chatId, events)
  const overflow = projection.tasks.length - MAX_NATIVE_TASKS_PER_CHAT
  if (overflow <= 0) return new Set<string>()
  const cleared = projection.tasks
    .filter((task) => task.availability === "cleared")
    .sort((a, b) => (a.completedAt ?? a.updatedAt) - (b.completedAt ?? b.updatedAt))
  return new Set(cleared.slice(0, overflow).map((task) => task.nativeId))
}

function withoutEvicted(event: NativeTaskEvent, evicted: ReadonlySet<string>): NativeTaskEvent | null {
  if (event.type === "native_task_list_reset") return event
  if (event.type !== "native_task_listed") return evicted.has(event.nativeId) ? null : event
  const rows = event.rows.filter((row) => !evicted.has(row.nativeId))
  return rows.length === event.rows.length ? event : { ...event, rows }
}

function compactLegacyNotes(events: readonly ChatTaskEvent[]): ChatTaskEvent[] {
  const noteIndexes: number[] = []
  events.forEach((event, index) => {
    if (event.type === "chat_task_note") noteIndexes.push(index)
  })
  if (noteIndexes.length <= MAX_LEGACY_CHAT_TASK_NOTES) return [...events]
  const drop = new Set(noteIndexes.slice(0, noteIndexes.length - MAX_LEGACY_CHAT_TASK_NOTES))
  return events.filter((_, index) => !drop.has(index))
}

function isLegacy(event: ChatTaskEvent): event is LegacyChatTaskEvent | LegacyTasksDismissedEvent {
  return !isNativeTaskEvent(event)
}

function lastResetOf(events: readonly ChatTaskEvent[]): ChatTaskEvent | null {
  for (let index = events.length - 1; index >= 0; index -= 1) {
    const event = events[index]
    if (event?.type === "native_task_list_reset") return event
  }
  return null
}

export function compactChatTaskEvents(chatId: string, events: readonly ChatTaskEvent[]): ChatTaskEvent[] {
  const deleted = new Set(events.flatMap((event) => (event.type === "native_task_deleted" ? [event.nativeId] : [])))
  const evicted = new Set([...deleted, ...evictableNativeIds(chatId, events)])
  const lastReset = lastResetOf(events)
  const kept: ChatTaskEvent[] = []
  for (const event of events) {
    if (isLegacy(event)) {
      kept.push(event)
      continue
    }
    if (event.type === "native_task_list_reset") {
      if (event === lastReset) kept.push(event)
      continue
    }
    if (event.type === "native_task_deleted" || nativeIdsOf(event).length === 0) {
      kept.push(event)
      continue
    }
    const next = withoutEvicted(event, evicted)
    if (next !== null) kept.push(next)
  }
  return compactLegacyNotes(kept)
}
