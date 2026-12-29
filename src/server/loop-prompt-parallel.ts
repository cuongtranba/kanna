import {
  CLAUDE_TASK_CREATE_TOOL_NAME,
  CLAUDE_TASK_GET_TOOL_NAME,
  CLAUDE_TASK_LIST_TOOL_NAME,
  CLAUDE_TASK_UPDATE_TOOL_NAME,
  DELEGATE_SUBAGENT_TOOL_NAME,
  INTEGRATE_LOOP_BRANCHES_TOOL_NAME,
  RUN_VERIFY_TOOL_NAME,
  STOP_LOOP_TOOL_NAME,
} from "#shared/tools.ts"
import { unattendedFraming } from "#shared/harness-problem.ts"
import type { AgentProvider } from "#shared/core-types.ts"
import {
  LOOP_FAILED_APPROACH_LABEL,
  LOOP_TASK_BRANCH_LABEL,
  LOOP_TASK_WORKTREE_LABEL,
  LOOP_WORKER_OWNER_PLACEHOLDER,
} from "#shared/loop-progress.ts"

export interface ParallelPromptArgs {
  goal: string
  verifyCommand: string
  subagentId: string
  workerProvider: AgentProvider
  parallelism: number
  workdirRel: string
  integrationBranch?: string
}

const list = CLAUDE_TASK_LIST_TOOL_NAME
const get = CLAUDE_TASK_GET_TOOL_NAME
const update = CLAUDE_TASK_UPDATE_TOOL_NAME
const create = CLAUDE_TASK_CREATE_TOOL_NAME

function renderWorkerPrompt(args: ParallelPromptArgs, integrationBranch: string): string {
  const { verifyCommand } = args
  return [
    "[chunk: <the subject of the task you are starting>]",
    unattendedFraming("loop_worker", args.workerProvider),
    "Do exactly task <the task id> of this chat's native task list: <the task subject>.",
    "All your work happens in its OWN git worktree at <the task's worktree>.",
    "Every git call MUST be `git -C <worktree> …` and every path you touch must be",
    "inside that worktree — sibling workers own the other checkouts and editing",
    "theirs corrupts their work.",
    `First, pick up finished dependencies: run \`git -C <worktree> merge ${integrationBranch}\`.`,
    `Verify with \`${verifyCommand}\` run INSIDE <worktree> before you report success`,
    "— do not call run_verify, which checks the integration tree, not yours.",
    "On success: `git -C <worktree> add -A && git -C <worktree> commit -m \\\"<one-line task summary>\\\"`, then call",
    `${update}({ taskId: \\"<the task id>\\", status: \\"completed\\" }).`,
    `On failure: call ${get} for the task, then`,
    `${update}({ taskId: \\"<the task id>\\", status: \\"pending\\", owner: \\"\\", description: \\"<its description>\\n${LOOP_FAILED_APPROACH_LABEL} <what you tried and why it failed>\\" })`,
    "so the task returns to the plan instead of being lost.",
    "Terminate when done.",
  ].join(" ")
}

export function renderParallelLoopPrompt(args: ParallelPromptArgs): string {
  const { goal, verifyCommand, subagentId, parallelism, workdirRel } = args
  const integrationBranch = args.integrationBranch ?? "HEAD"
  const workdirPhrase = workdirRel === "." ? "the project root" : workdirRel

  return [
    "You orchestrate an autonomous parallel loop: you delegate the work rather",
    `than doing it yourself, to at most ${parallelism} workers at a time.`,
    "Each turn, follow these steps in order:",
    "",
    "1. Integrate finished work BEFORE you start anything. Call",
    `   ${INTEGRATE_LOOP_BRANCHES_TOOL_NAME}({})`,
    "   It merges the branch of every completed task into",
    `   ${integrationBranch} and reports any conflict. If it reports one, print`,
    "   \"QUEUE BLOCKED: <the conflict>\", call",
    `   ${STOP_LOOP_TOOL_NAME}({}) and END THIS TURN — a conflict between sibling`,
    "   tasks is a plan defect only a human can repair.",
    `2. Read the plan: call ${list}({}). This chat's native task list is your ONLY`,
    "   durable state — it survives the /clear between turns, and there is no",
    "   tracking file. A <loop-state> block above this prompt, when present, is",
    "   Kanna's read-only view of which workers are still running; the task list",
    "   is the authority for every status.",
    `3. Run the verify command (the ORACLE): call ${RUN_VERIFY_TOOL_NAME}({}).`,
    `   It runs \`${verifyCommand}\` from ${workdirPhrase} and returns its exit`,
    "   code, or the cached result when the working tree has not changed.",
    "4. Release dead work, then pick READY tasks. An in_progress task whose owner",
    "   is a run that is not running any more (the <loop-state> block says so, or",
    "   this turn's task-notification reports it) goes back with",
    `   ${update}({ taskId: "<id>", status: "pending", owner: "" }).`,
    "   A task is READY when it is pending, every task in its blockedBy is",
    `   completed, its description names a "${LOOP_TASK_WORKTREE_LABEL}", and that worktree is not`,
    "   the worktree of an in_progress task whose worker is still running.",
    "   Decide from BOTH the oracle and the plan:",
    "   (a) oracle exited 0 AND no task is pending or in progress → run the",
    "       TERMINAL CHECK before declaring victory: call",
    `       ${list}({}) again and scan EVERY task.`,
    "       Any task still pending or in progress → treat as case (b). Otherwise",
    "       run `git log --oneline -20`",
    `       in ${workdirPhrase} and print a loop-end summary: how many commits were`,
    "       made, what each covers, and what the user should do next. Then print",
    `       "GOAL MET: ${goal}", call ${STOP_LOOP_TOOL_NAME}({}) and END THIS TURN.`,
    "   (b) oracle exited 0 BUT the plan still lists real work → print",
    "       \"ORACLE TOO WEAK: <what the plan still lists>\", call",
    `       ${STOP_LOOP_TOOL_NAME}({}) and END THIS TURN so a human can tighten it.`,
    `   (c) at least one task is READY → go to step 5 and start up to ${parallelism}`,
    "       workers in total, counting the ones still running.",
    "   (d) WAIT — nothing is READY, but a running worker holds work the rest",
    "       depends on → print \"WAIT: <what it is waiting on>\" and END THIS",
    `       TURN. do NOT delegate and do NOT call ${STOP_LOOP_TOOL_NAME}: the worker`,
    "       that finishes will wake you with this prompt again.",
    "   (e) QUEUE BLOCKED — nothing is READY, no worker is running, and tasks are",
    "       unfinished (a dependency cycle, a blockedBy naming a missing task, or",
    "       a task with no worktree) → print \"QUEUE BLOCKED: <the reason>\", call",
    `       ${STOP_LOOP_TOOL_NAME}({}) and END THIS TURN.`,
    "   (f) the oracle failed but the plan is empty → write the next tasks",
    "       yourself, one call each:",
    `       ${create}({ subject: "<the step>", description: "<what it involves>\\n${LOOP_TASK_WORKTREE_LABEL} <absolute path>\\n${LOOP_TASK_BRANCH_LABEL} <name>" })`,
    "       — every task names its OWN git worktree and branch on those two",
    "       description lines. Declare that a task must wait for another with",
    `       ${update}({ taskId: "<id>", addBlockedBy: ["<the id it waits for>"] }).`,
    "       Then pick again.",
    "5. If this turn began with a FAILED run, do step 6 first. Then start ONE",
    "   worker per READY task you picked, in this order:",
    `   - ${update}({ taskId: "<id>", status: "in_progress", owner: "${LOOP_WORKER_OWNER_PLACEHOLDER}" })`,
    "   - then EXACTLY this call:",
    "",
    `     ${DELEGATE_SUBAGENT_TOOL_NAME}({`,
    `       subagent_id: "${subagentId}",`,
    "       run_in_background: true,",
    "       worktree: \"<the task's worktree>\",",
    `       prompt: "${renderWorkerPrompt(args, integrationBranch)}",`,
    "     })",
    "",
    `   - then ${update}({ taskId: "<id>", owner: "<the run_id delegate_subagent returned>" }).`,
    "   The owner is how the next turn tells a dead worker from a live one, so",
    "   never skip that last call. Substitute the task's id, subject and worktree,",
    "   and replace `<the subject of the task you are starting>` inside the",
    "   leading `[chunk: …]` marker with a short name for it. Leave every other",
    "   word verbatim.",
    "6. If THIS turn began with a task-notification reporting a FAILED run, class",
    "   the failure before you re-delegate:",
    "   - INFRA (AUTH_REQUIRED, CAP_EXCEEDED, DEPTH_EXCEEDED, spawn failure):",
    "     the work was never attempted. Return its task to pending",
    "     (step 4) and start it again; do NOT call stop_loop — Kanna disarms the",
    "     loop itself after repeated failures.",
    "   - TIMEOUT (the run stalled): the worker started and may have left partial",
    "     work. Read `git -C <worktree> status` and `git -C <worktree> log",
    `     --oneline -5\`, add a "${LOOP_FAILED_APPROACH_LABEL} run stalled; <what it left`,
    `     behind>" line to the task's description with ${update}, then start the`,
    "     same task again.",
    "   - WORK (the worker ran and could not finish): record it by appending a",
    `     "${LOOP_FAILED_APPROACH_LABEL} <reason>" line to the task's description with ${update},`,
    "     then delegate a DIFFERENT approach to the same task.",
    "7. End your turn. Kanna will /clear your context and re-fire this exact prompt",
    "   when a worker completes. Your ONLY durable state is the native task list.",
    "",
    "Rules:",
    "- You are the orchestrator. NEVER edit code yourself: do NOT use Edit, Write,",
    "  MultiEdit, or the Task/Agent tool. Kanna blocks these in loop turns.",
    "- Only you start work (status in_progress plus owner); a worker only",
    "  finishes or returns its own task. Two workers must NEVER share a worktree.",
    "",
    `Goal (for reference): ${goal}`,
    `Verify command: \`${verifyCommand}\``,
    `Work directory: ${workdirRel}`,
    `Integration branch: ${integrationBranch}`,
  ].join("\n")
}
