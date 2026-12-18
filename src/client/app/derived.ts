import {
  CLAUDE_ASK_USER_QUESTION_TOOL_NAME,
  CLAUDE_EXIT_PLAN_MODE_TOOL_NAME,
  CLAUDE_TODO_WRITE_TOOL_NAME,
} from "../../shared/tools"
import type { HydratedTranscriptMessage, HydratedToolCall, KannaStatus } from "../../shared/types"

function isProcessedToolCall(m: HydratedTranscriptMessage): m is HydratedToolCall {
  return m.kind === "tool"
}

export const SPECIAL_TRANSCRIPT_TOOL_NAMES = {
  askUserQuestion: CLAUDE_ASK_USER_QUESTION_TOOL_NAME,
  exitPlanMode: CLAUDE_EXIT_PLAN_MODE_TOOL_NAME,
  todoWrite: CLAUDE_TODO_WRITE_TOOL_NAME,
} as const

export interface CompletedTurn {
  readonly resultId: string
  readonly changedFiles: boolean
}

export interface LatestToolIds {
  askUserQuestion: string | null
  exitPlanMode: string | null
  todoWrite: string | null
  completedTurn: CompletedTurn | null
  openTurnChangedFiles: boolean
}

export const NO_LATEST_TOOL_IDS: LatestToolIds = {
  askUserQuestion: null,
  exitPlanMode: null,
  todoWrite: null,
  completedTurn: null,
  openTurnChangedFiles: false,
}

const FILE_CHANGING_TOOL_KINDS = new Set<HydratedToolCall["toolKind"]>(["write_file", "edit_file", "delete_file"])

function changedAFile(message: HydratedTranscriptMessage): boolean {
  return isProcessedToolCall(message) && FILE_CHANGING_TOOL_KINDS.has(message.toolKind) && message.result !== undefined && message.isError !== true
}

function turnChangedFilesBefore(messages: readonly HydratedTranscriptMessage[], end: number): boolean {
  for (let index = end - 1; index >= 0; index -= 1) {
    const entry = messages[index]
    if (entry.kind === "result" || entry.kind === "user_prompt") return false
    if (changedAFile(entry)) return true
  }
  return false
}

function findCompletedTurn(messages: HydratedTranscriptMessage[]): CompletedTurn | null {
  for (let index = messages.length - 1; index >= 0; index -= 1) {
    const message = messages[index]
    if (message.kind === "user_prompt") return null
    if (message.kind !== "result") continue
    if (!message.success || message.cancelled) return null
    return { resultId: message.id, changedFiles: turnChangedFilesBefore(messages, index) }
  }
  return null
}

function findLatestToolId(
  messages: HydratedTranscriptMessage[],
  toolName: string,
  includeResolved: boolean,
): string | null {
  for (let index = messages.length - 1; index >= 0; index -= 1) {
    const message = messages[index]
    if (!isProcessedToolCall(message)) continue
    if (message.toolName === toolName && (includeResolved || !message.result)) {
      return message.id
    }
  }
  return null
}

export function getLatestToolIds(messages: HydratedTranscriptMessage[]): LatestToolIds {
  return {
    askUserQuestion: findLatestToolId(messages, SPECIAL_TRANSCRIPT_TOOL_NAMES.askUserQuestion, false),
    exitPlanMode: findLatestToolId(messages, SPECIAL_TRANSCRIPT_TOOL_NAMES.exitPlanMode, false),
    todoWrite: findLatestToolId(messages, SPECIAL_TRANSCRIPT_TOOL_NAMES.todoWrite, true),
    completedTurn: findCompletedTurn(messages),
    openTurnChangedFiles: turnChangedFilesBefore(messages, messages.length),
  }
}

export function pendingDecisionMessageId(messages: readonly HydratedTranscriptMessage[], latestToolIds: Pick<LatestToolIds, "askUserQuestion" | "exitPlanMode">): string | null {
  for (let index = messages.length - 1; index >= 0; index -= 1) {
    const message = messages[index]
    if (message.kind === "pending_tool_request") return message.id
    if (message.id === latestToolIds.exitPlanMode || message.id === latestToolIds.askUserQuestion) return message.id
  }
  return null
}

export function isPrimaryChatInstance(chatId: string | null, activeChatId: string | null): boolean {
  return chatId !== null && chatId === activeChatId
}

export function isActiveChatStatus(status: KannaStatus | null): boolean {
  return status === "starting" || status === "running" || status === "waiting_for_user"
}
