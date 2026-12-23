import type { NativeTaskRecord } from "#shared/chat-tasks/read-model.ts"
import { readLoopTaskWorkspace } from "#shared/loop-progress.ts"
import { CLAUDE_TASK_LIST_TOOL_NAME } from "#shared/tools.ts"

const MAX_IN_PROGRESS_ROWS = 20
const MAX_SUBJECT = 80

export type LoopRunLiveness = "running" | "finished" | "unknown"

function cap(text: string): string {
  return text.length <= MAX_SUBJECT ? text : `${text.slice(0, MAX_SUBJECT - 1).trimEnd()}…`
}

function inProgressRow(task: NativeTaskRecord, liveness: (runId: string) => LoopRunLiveness): string {
  const owner = task.owner === null ? "no owner" : `owner ${task.owner} (${liveness(task.owner)})`
  const { worktree } = readLoopTaskWorkspace(task.description)
  return `- #${task.nativeId} ${cap(task.subject)} — ${owner}${worktree === null ? "" : `; worktree ${worktree}`}`
}

export function renderLoopStateBlock(args: {
  tasks: readonly NativeTaskRecord[]
  runLiveness: (runId: string) => LoopRunLiveness
  timeNotice: string | null
}): string {
  const count = (predicate: (task: NativeTaskRecord) => boolean): number => args.tasks.filter(predicate).length
  const missing = count((task) => task.availability === "missing")
  const inProgress = args.tasks.filter((task) => task.status === "in_progress" && task.availability === "live")
  const lines = [
    "<loop-state>",
    `Kanna's read-only view of this chat's native task list as last observed; ${CLAUDE_TASK_LIST_TOOL_NAME} is the authority.`,
    `Tasks (${String(args.tasks.length)}): ${String(count((task) => task.status === "completed"))} completed · ${String(inProgress.length)} in progress · ${String(count((task) => task.status === "pending"))} pending${missing > 0 ? ` · ${String(missing)} missing from the last native read` : ""}`,
  ]
  if (args.timeNotice !== null) lines.push(args.timeNotice)
  if (inProgress.length > 0) {
    lines.push("In progress:")
    lines.push(...inProgress.slice(0, MAX_IN_PROGRESS_ROWS).map((task) => inProgressRow(task, args.runLiveness)))
  }
  lines.push("</loop-state>")
  return lines.join("\n")
}

export function composeLoopWakePrompt(args: {
  notice: string
  prompt: string
  tasks: readonly NativeTaskRecord[]
  runLiveness: (runId: string) => LoopRunLiveness
  timeNotice: string | null
}): string {
  if (args.tasks.length === 0 && args.timeNotice === null) return `${args.notice}\n\n${args.prompt}`
  const block = renderLoopStateBlock({ tasks: args.tasks, runLiveness: args.runLiveness, timeNotice: args.timeNotice })
  return `${args.notice}\n\n${block}\n\n${args.prompt}`
}
