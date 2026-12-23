import type {
  LoopProgressSnapshot,
  LoopRateLimitInfo,
  LoopRow,
  LoopRowStatus,
  SubagentRunSnapshot,
} from "#shared/types.ts"
import { isBlockedNativeTask, type NativeTaskRecord } from "#shared/chat-tasks/read-model.ts"
import {
  CLAUDE_TASK_CREATE_TOOL_NAME,
  CLAUDE_TASK_LIST_TOOL_NAME,
  CLAUDE_TASK_UPDATE_TOOL_NAME,
  DELEGATE_SUBAGENT_TOOL_NAME,
  INTEGRATE_LOOP_BRANCHES_TOOL_NAME,
  STOP_LOOP_TOOL_NAME,
} from "#shared/tools.ts"

export const LOOP_FAILED_APPROACH_LABEL = "Failed approach:"
export const LOOP_TASK_WORKTREE_LABEL = "worktree:"
export const LOOP_TASK_BRANCH_LABEL = "branch:"
export const LOOP_WORKER_OWNER_PLACEHOLDER = "kanna-loop"

export interface LoopTaskWorkspace {
  readonly worktree: string | null
  readonly branch: string | null
}

function labelledLine(lines: readonly string[], label: string): string | null {
  for (const line of lines) {
    const trimmed = line.trim()
    if (!trimmed.toLowerCase().startsWith(label)) continue
    const value = trimmed.slice(label.length).trim()
    return value.length > 0 ? value : null
  }
  return null
}

export function readLoopTaskWorkspace(description: string | null): LoopTaskWorkspace {
  const lines = (description ?? "").split("\n")
  return {
    worktree: labelledLine(lines, LOOP_TASK_WORKTREE_LABEL),
    branch: labelledLine(lines, LOOP_TASK_BRANCH_LABEL),
  }
}

export const MAX_CONSECUTIVE_LOOP_FAILURES = 3

export function loopFailureBudget(parallelism: number): number {
  return MAX_CONSECUTIVE_LOOP_FAILURES + Math.max(0, parallelism - 1)
}

export interface LoopStepInvariant {
  readonly id: string
  readonly requires: readonly string[]
}

const SHARED_STEP_INVARIANTS = {
  readPlan: { id: "read-plan", requires: [CLAUDE_TASK_LIST_TOOL_NAME] },
  delegate: { id: "delegate", requires: [DELEGATE_SUBAGENT_TOOL_NAME, "run_in_background: true", "[chunk:", "END THIS TURN"] },
  stop: { id: "stop", requires: [STOP_LOOP_TOOL_NAME] },
  hardRules: { id: "hard-rules", requires: ["NEVER edit code yourself", "/clear"] },
  retry: { id: "retry", requires: ["AUTH_REQUIRED", "do NOT call stop_loop", LOOP_FAILED_APPROACH_LABEL] },
} satisfies Record<string, LoopStepInvariant>

export const LOOP_STEP_INVARIANTS: readonly LoopStepInvariant[] = [
  SHARED_STEP_INVARIANTS.readPlan,
  { id: "decide", requires: ["BOTH", "GOAL MET", "ORACLE TOO WEAK", "TERMINAL CHECK", "EVERY task", "loop-end summary"] },
  SHARED_STEP_INVARIANTS.delegate,
  SHARED_STEP_INVARIANTS.stop,
  { id: "worker", requires: [CLAUDE_TASK_UPDATE_TOOL_NAME, LOOP_FAILED_APPROACH_LABEL, "Before you mark the last task completed", "git add -A"] },
  { id: "plan", requires: [CLAUDE_TASK_CREATE_TOOL_NAME] },
  SHARED_STEP_INVARIANTS.hardRules,
  SHARED_STEP_INVARIANTS.retry,
]

export const LOOP_PARALLEL_STEP_INVARIANTS: readonly LoopStepInvariant[] = [
  SHARED_STEP_INVARIANTS.readPlan,
  { id: "integrate", requires: [INTEGRATE_LOOP_BRANCHES_TOOL_NAME, "BEFORE you start"] },
  { id: "start", requires: ["owner", "run_id", "READY"] },
  {
    id: "decide",
    requires: [
      "GOAL MET",
      "ORACLE TOO WEAK",
      "TERMINAL CHECK",
      "EVERY task",
      "loop-end summary",
      "WAIT",
      "QUEUE BLOCKED",
      "do NOT delegate",
    ],
  },
  SHARED_STEP_INVARIANTS.delegate,
  SHARED_STEP_INVARIANTS.stop,
  {
    id: "worker-settle",
    requires: [CLAUDE_TASK_UPDATE_TOOL_NAME, LOOP_FAILED_APPROACH_LABEL, "returns to the plan"],
  },
  { id: "worktree", requires: ["its OWN git worktree", "git -C", LOOP_TASK_WORKTREE_LABEL, LOOP_TASK_BRANCH_LABEL] },
  SHARED_STEP_INVARIANTS.hardRules,
  SHARED_STEP_INVARIANTS.retry,
]

const MAX_LABEL = 80

function cap(text: string): string {
  if (text.length <= MAX_LABEL) return text
  return `${text.slice(0, MAX_LABEL - 1).trimEnd()}…`
}

export function parseChunkMarker(prompt: string): string | null {
  const match = /^\s*\[chunk:\s*([^\]]*)\]/i.exec(prompt)
  if (!match) return null
  const body = (match[1] ?? "").trim()
  if (body.length === 0) return null
  if (body.startsWith("<") && body.endsWith(">")) return null
  return cap(body)
}

export function deriveChunkLabel(prompt: string): string {
  const marker = parseChunkMarker(prompt)
  if (marker !== null) return marker
  const firstLine =
    prompt
      .split("\n")
      .map((line) => line.trim())
      .find((line) => line.length > 0) ?? ""
  const stripped = firstLine.replace(/^(#{1,6}\s+|[-*+]\s+|\d+[.)]\s+|>\s+)/, "").trim()
  const cleaned = stripped.length > 0 ? stripped : firstLine
  return cap(cleaned)
}

function rowStatusFor(run: SubagentRunSnapshot): LoopRowStatus {
  switch (run.status) {
    case "running":
      return "running"
    case "completed":
      return "done"
    default:
      return "failed"
  }
}

export interface BuildLoopProgressInput {
  chatId: string
  armed: boolean
  loopArmedAt: number | null
  runs: readonly SubagentRunSnapshot[]
  rateLimit: LoopRateLimitInfo | null
  tasks: readonly NativeTaskRecord[]
  legacyUnfinished: number
}

function runRow(run: SubagentRunSnapshot): LoopRow {
  return {
    runId: run.runId,
    label: run.label ?? run.subagentName,
    status: rowStatusFor(run),
    startedAt: run.startedAt,
    finishedAt: run.finishedAt,
  }
}

function taskStatus(task: NativeTaskRecord, all: readonly NativeTaskRecord[]): LoopRowStatus {
  if (task.availability === "missing") return "missing"
  if (task.status === "completed") return "done"
  if (task.status === "in_progress") return "running"
  return isBlockedNativeTask(task, all) ? "blocked" : "pending"
}

function taskLabel(task: NativeTaskRecord): string {
  if (task.availability === "missing") return `${task.subject} (not in the last native task list)`
  return task.status === "in_progress" && task.activeForm ? task.activeForm : task.subject
}

function taskRow(task: NativeTaskRecord, all: readonly NativeTaskRecord[]): LoopRow {
  return {
    runId: `task:${task.nativeId}`,
    label: taskLabel(task),
    status: taskStatus(task, all),
    startedAt: task.createdAt,
    finishedAt: task.completedAt,
  }
}

export function buildLoopProgress(input: BuildLoopProgressInput): LoopProgressSnapshot {
  const runs = input.runs
    .filter((run) => run.depth === 0 && run.startedAt >= (input.loopArmedAt ?? 0))
    .sort((a, b) => a.startedAt - b.startedAt)

  const tasks = input.tasks
  const rows: LoopRow[] = tasks.map((task) => taskRow(task, tasks))

  if (input.armed) {
    const ownerRunIds = new Set(
      tasks.map((task) => task.owner).filter((id): id is string => id !== null),
    )
    const errored = runs.filter(
      (run) => run.status !== "running" && run.status !== "completed" && !ownerRunIds.has(run.runId),
    )
    rows.push(...errored.map(runRow))
  }

  return {
    chatId: input.chatId,
    armed: input.armed,
    rows,
    rateLimit: input.rateLimit,
    completed: tasks.filter((task) => task.status === "completed").length,
    total: tasks.length,
    legacyUnfinished: input.legacyUnfinished,
  }
}
