import { compactChatTaskEvents } from "#shared/chat-tasks/compact.ts"
import { OBSERVED_NATIVE_TOOL_KINDS, observeNativeTaskCall } from "#shared/chat-tasks/native-mirror.ts"
import { deriveChatTasks, type ChatTaskProjection } from "#shared/chat-tasks/read-model.ts"
import { claudeTaskListId, type ChatTaskEvent, type NativeTaskEvent } from "#shared/chat-tasks/types.ts"
import { isJsonObject, type JsonValue } from "#shared/json.ts"
import type { NormalizedToolCall } from "#shared/tool-call-types.ts"
import type { TranscriptEntry } from "#shared/types.ts"

const MAX_PENDING_NATIVE_TASK_CALLS = 64

export function applyChatTaskEvent(
  chatTasksByChatId: Map<string, ChatTaskEvent[]>,
  event: ChatTaskEvent,
): void {
  const existing = chatTasksByChatId.get(event.chatId) ?? []
  existing.push(event)
  chatTasksByChatId.set(event.chatId, compactChatTaskEvents(event.chatId, existing))
}

export function projectChatTasks(
  chatTasksByChatId: ReadonlyMap<string, readonly ChatTaskEvent[]>,
  chatId: string,
): ChatTaskProjection {
  return deriveChatTasks(chatId, chatTasksByChatId.get(chatId) ?? [])
}

export type PendingNativeTaskCalls = Map<string, NormalizedToolCall>

function rememberPendingCall(pending: PendingNativeTaskCalls, tool: NormalizedToolCall): void {
  pending.set(tool.toolId, tool)
  while (pending.size > MAX_PENDING_NATIVE_TASK_CALLS) {
    const oldest = pending.keys().next()
    if (oldest.done === true) break
    pending.delete(oldest.value)
  }
}

function parseDebugRaw(debugRaw: string | undefined): JsonValue {
  if (debugRaw === undefined) return null
  try {
    const parsed: JsonValue = JSON.parse(debugRaw)
    return parsed
  } catch {
    return null
  }
}

function structuredResultOf(entry: Extract<TranscriptEntry, { kind: "tool_result" }>): JsonValue | null {
  const frame = parseDebugRaw(entry.debugRaw)
  if (!isJsonObject(frame) || frame.tool_use_result === undefined) return null
  return frame.tool_use_result
}

function resultTextOf(entry: Extract<TranscriptEntry, { kind: "tool_result" }>): string {
  return typeof entry.content === "string" ? entry.content : ""
}

export interface ObserveNativeTaskEntryArgs {
  readonly pending: PendingNativeTaskCalls
  readonly chatId: string
  readonly runId: string | null
  readonly entry: TranscriptEntry
  readonly now: number
}

export function observeNativeTaskEntry(args: ObserveNativeTaskEntryArgs): readonly NativeTaskEvent[] {
  const { entry } = args
  if (entry.kind === "tool_call") {
    if (OBSERVED_NATIVE_TOOL_KINDS.has(entry.tool.toolKind)) rememberPendingCall(args.pending, entry.tool)
    return []
  }
  if (entry.kind !== "tool_result") return []
  const tool = args.pending.get(entry.toolId)
  if (!tool) return []
  args.pending.delete(entry.toolId)
  return observeNativeTaskCall({
    chatId: args.chatId,
    listId: claudeTaskListId(args.chatId),
    timestamp: args.now,
    tool,
    structured: structuredResultOf(entry),
    text: resultTextOf(entry),
    isError: entry.isError === true,
    toolUseId: entry.toolId,
    runId: args.runId,
  })
}
