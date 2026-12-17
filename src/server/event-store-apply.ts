import type { AgentProvider, TranscriptEntry } from "#shared/types.ts"
import type { StoreEvent, StoreState } from "#server/events.ts"
import { isEventOf } from "#server/event-routes.ts"
import {
  applyChatLifecycleEvent,
  applyChatMessageMetadata,
  applyAutoContinueToState,
  applyProjectEvent,
  applyStackEvent,
} from "#server/event-store-chat-lifecycle.ts"
import { applyChatToolEvent } from "#server/event-store-chat-tools.ts"
import { applySubagentEvent } from "#server/event-store-subagent.ts"
import { applyChatTaskEvent } from "#server/event-store-tasks.ts"
import { applyToolRequestEvent } from "#server/event-store-tool-requests.ts"

export function applyStoreEvent(
  event: StoreEvent,
  state: StoreState,
  legacyMessagesByChatId: Map<string, TranscriptEntry[]>,
  replayChatProvider: Map<string, AgentProvider | null>,
): void {
  if (isEventOf("autoContinue", event)) {
    applyAutoContinueToState(state.autoContinueEventsByChatId, event)
  } else if (isEventOf("project", event)) {
    applyProjectEvent(state, event)
  } else if (isEventOf("chat", event)) {
    applyChatLifecycleEvent(state, replayChatProvider, event)
  } else if (isEventOf("message", event)) {
    applyChatMessageMetadata(state.chatsById, event.chatId, event.entry)
    const existing = legacyMessagesByChatId.get(event.chatId) ?? []
    existing.push({ ...event.entry })
    legacyMessagesByChatId.set(event.chatId, existing)
  } else if (isEventOf("stack", event)) {
    applyStackEvent(state.stacksById, event)
  } else if (isEventOf("subagent", event)) {
    applySubagentEvent(state.subagentRunsByChatId, event)
  } else if (isEventOf("chatTool", event)) {
    applyChatToolEvent(state.pendingChatToolsByChatId, event)
  } else if (isEventOf("toolRequest", event)) {
    applyToolRequestEvent(state.toolRequestsById, event)
  } else if (isEventOf("chatTask", event)) {
    applyChatTaskEvent(state.chatTasksByChatId, event)
  }
}
