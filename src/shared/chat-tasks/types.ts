import type { JsonObject } from "#shared/json.ts"
import { STORE_VERSION } from "#shared/core-types.ts"

export const CHAT_TASK_EVENT_VERSION = STORE_VERSION

export const MAX_NATIVE_TASKS_PER_CHAT = 200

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
