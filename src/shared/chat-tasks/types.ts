import type { JsonObject } from "#shared/json.ts"
import { STORE_VERSION } from "#shared/core-types.ts"

export const CHAT_TASK_EVENT_VERSION = STORE_VERSION

export const MAX_NATIVE_TASKS_PER_CHAT = 200
export const MAX_LEGACY_CHAT_TASK_NOTES = 200

const CLAUDE_TASK_LIST_ID_PREFIX = "kanna-"

export function claudeTaskListId(chatId: string): string {
  return `${CLAUDE_TASK_LIST_ID_PREFIX}${chatId.replace(/[^a-zA-Z0-9_-]/g, "-")}`
}

export type NativeTaskStatus = "pending" | "in_progress" | "completed"

export interface NativeTaskRow {
  readonly nativeId: string
  readonly subject: string
  readonly status: NativeTaskStatus
  readonly owner?: string
  readonly blockedBy?: readonly string[]
}

export interface NativeTaskDetail extends NativeTaskRow {
  readonly description: string
  readonly blocks: readonly string[]
}

export interface NativeTaskPatch {
  readonly subject?: string
  readonly description?: string
  readonly activeForm?: string
  readonly status?: NativeTaskStatus
  readonly owner?: string
  readonly addBlocks?: readonly string[]
  readonly addBlockedBy?: readonly string[]
  readonly metadata?: JsonObject
}

interface NativeTaskEventBase {
  readonly v: typeof CHAT_TASK_EVENT_VERSION
  readonly timestamp: number
  readonly chatId: string
  readonly listId: string
  readonly sourceToolUseId: string
  readonly runId: string | null
}

export type NativeTaskEvent =
  | (NativeTaskEventBase & {
    readonly type: "native_task_created"
    readonly nativeId: string
    readonly subject: string
    readonly description?: string
    readonly activeForm?: string
    readonly metadata?: JsonObject
  })
  | (NativeTaskEventBase & {
    readonly type: "native_task_updated"
    readonly nativeId: string
    readonly patch: NativeTaskPatch
  })
  | (NativeTaskEventBase & {
    readonly type: "native_task_deleted"
    readonly nativeId: string
  })
  | (NativeTaskEventBase & {
    readonly type: "native_task_listed"
    readonly rows: readonly NativeTaskRow[]
  })
  | (NativeTaskEventBase & {
    readonly type: "native_task_fetched"
    readonly nativeId: string
    readonly task: NativeTaskDetail | null
  })
  | {
    readonly v: typeof CHAT_TASK_EVENT_VERSION
    readonly type: "native_task_list_reset"
    readonly timestamp: number
    readonly chatId: string
    readonly listId: string
  }

export type LegacyChatTaskStatus = "pending" | "in_progress" | "completed"
export type LegacyChatTaskNoteKind = "progress" | "failed_approach" | "decision"

interface LegacyChatTaskPatch {
  readonly subject?: string
  readonly activeForm?: string | null
  readonly description?: string | null
  readonly status?: LegacyChatTaskStatus
  readonly needs?: readonly string[]
  readonly worktree?: string | null
  readonly branch?: string | null
}

interface LegacyChatTaskEventBase {
  readonly v: typeof CHAT_TASK_EVENT_VERSION
  readonly timestamp: number
  readonly chatId: string
}

export type LegacyChatTaskEvent =
  | (LegacyChatTaskEventBase & {
    readonly type: "chat_task_created"
    readonly taskId: string
    readonly subject: string
    readonly activeForm?: string
    readonly description?: string
    readonly source: "kanna" | "native"
    readonly needs?: readonly string[]
    readonly worktree?: string | null
    readonly branch?: string | null
    readonly originRunId?: string | null
    readonly sourceToolUseId?: string
  })
  | (LegacyChatTaskEventBase & {
    readonly type: "chat_task_updated"
    readonly taskId: string
    readonly patch: LegacyChatTaskPatch
    readonly originRunId?: string | null
    readonly sourceToolUseId?: string
  })
  | (LegacyChatTaskEventBase & {
    readonly type: "chat_task_deleted"
    readonly taskId: string
    readonly sourceToolUseId?: string
  })
  | (LegacyChatTaskEventBase & {
    readonly type: "chat_task_claimed"
    readonly taskId: string
    readonly claimId: string
    readonly originRunId?: string | null
  })
  | (LegacyChatTaskEventBase & {
    readonly type: "chat_task_run_bound"
    readonly taskId: string
    readonly claimId: string
    readonly runId: string
  })
  | (LegacyChatTaskEventBase & {
    readonly type: "chat_task_settled"
    readonly taskId: string
    readonly claimId: string
    readonly outcome: "done" | "release" | "reclaimed"
    readonly reason?: "dead_run" | "boot" | "grace" | "worker"
  })
  | (LegacyChatTaskEventBase & {
    readonly type: "chat_task_integrated"
    readonly taskId: string
  })
  | (LegacyChatTaskEventBase & {
    readonly type: "chat_task_note"
    readonly noteId: string
    readonly taskId: string | null
    readonly noteKind: LegacyChatTaskNoteKind
    readonly text: string
    readonly originRunId?: string | null
  })
  | (LegacyChatTaskEventBase & {
    readonly type: "chat_task_epoch_advanced"
    readonly epoch: number
  })
  | (LegacyChatTaskEventBase & {
    readonly type: "chat_task_list_cleared"
  })
  | (LegacyChatTaskEventBase & {
    readonly type: "chat_task_native_synced"
    readonly rows: readonly { readonly nativeId: string; readonly subject: string; readonly status: LegacyChatTaskStatus }[]
    readonly scope?: string
    readonly sourceToolUseId?: string
  })

export interface LegacyTasksDismissedEvent {
  readonly v: typeof CHAT_TASK_EVENT_VERSION
  readonly type: "legacy_tasks_dismissed"
  readonly timestamp: number
  readonly chatId: string
  readonly taskIds: readonly string[]
}

export type ChatTaskEvent = NativeTaskEvent | LegacyChatTaskEvent | LegacyTasksDismissedEvent

export type ChatTaskEventType = ChatTaskEvent["type"]

export function isNativeTaskEvent(event: ChatTaskEvent): event is NativeTaskEvent {
  switch (event.type) {
    case "native_task_created":
    case "native_task_updated":
    case "native_task_deleted":
    case "native_task_listed":
    case "native_task_fetched":
    case "native_task_list_reset":
      return true
    default:
      return false
  }
}
