
import path from "node:path"

import { unattendedFraming } from "#shared/harness-problem.ts"
import type { AgentProvider } from "#shared/core-types.ts"
import {
  CLAUDE_TASK_CREATE_TOOL_NAME,
  CLAUDE_TASK_GET_TOOL_NAME,
  CLAUDE_TASK_LIST_TOOL_NAME,
  CLAUDE_TASK_UPDATE_TOOL_NAME,
  DELEGATE_SUBAGENT_TOOL_NAME,
  RUN_VERIFY_TOOL_NAME,
  STOP_LOOP_TOOL_NAME,
} from "#shared/tools.ts"
import { LOOP_FAILED_APPROACH_LABEL, LOOP_PARALLEL_STEP_INVARIANTS, LOOP_STEP_INVARIANTS } from "#shared/loop-progress.ts"
import { boundViolation } from "#shared/numeric.ts"
import { TIME_BUDGET_MINUTES_BOUND } from "#shared/run-time.ts"
import { shellCommandIsParseable } from "#server/input-validation.ts"
import { renderParallelLoopPrompt } from "#server/loop-prompt-parallel.ts"

export const MAX_PARALLELISM = 3

export const DEFAULT_INTEGRATION_BRANCH = "HEAD"

export interface LoopSetupInput {
  goal: string
  verifyCommand: string
  chunkHint?: string
  subagentId?: string
  workdir?: string
  parallelism?: number
  integrationBranch?: string
  timeBudgetMinutes?: number
  force?: boolean
}

export interface LoopSetupContext {
  roster: readonly { id: string; name: string; triggerMode: "auto" | "manual"; provider: AgentProvider }[]
  defaultLoopSubagentId: string | null
}

export interface ResolvedLoopSetup {
  goal: string
  verifyCommand: string
  workdirAbs: string
  workdirRel: string
  chunkHint: string | null
  subagentId: string
  parallelism: number
  integrationBranch: string
  timeBudgetMinutes: number | null
  prompt: string
}

export type LoopSetupValidation =
  | { ok: true; resolved: ResolvedLoopSetup }
  | { ok: false; errors: string[] }

function isNonBlankString<T>(v: T): v is T & string {
  return typeof v === "string" && v.trim().length > 0
}

function renderLoopPrompt(args: {
  goal: string
  verifyCommand: string
  subagentId: string
  workerProvider: AgentProvider
  parallelism: number
  workdirRel: string
  integrationBranch?: string
}): string {
  if (args.parallelism > 1) return renderParallelLoopPrompt(args)
  const { goal, verifyCommand, subagentId, workdirRel } = args
  const workdirPhrase = workdirRel === "." ? "the project root" : workdirRel
  const list = CLAUDE_TASK_LIST_TOOL_NAME
  const get = CLAUDE_TASK_GET_TOOL_NAME
  const update = CLAUDE_TASK_UPDATE_TOOL_NAME
  const create = CLAUDE_TASK_CREATE_TOOL_NAME
  const workerPrompt = [
    "[chunk: <the subject of the task you are delegating>]",
    unattendedFraming("loop_worker", args.workerProvider),
    `Do task <the task id> of this chat's native task list. All work happens in ${workdirPhrase}.`,
    `Read it in full with ${get}({ taskId: \\"<the task id>\\" }) and see the whole plan with ${list}({}) — the native task list IS the plan, shared with the orchestrator; there is no file to read.`,
    `Verify your work with \`${verifyCommand}\` before you report success.`,
    "On success: commit all changes — run `git add -A && git commit -m \\\"<one-line task summary>\\\"` in the work directory; then call",
    `${update}({ taskId: \\"<the task id>\\", status: \\"completed\\" }).`,
    "Before you mark the last task completed, run the TERMINAL CHECK: call",
    `${list}({}) and confirm EVERY task is completed.`,
    "If any remains, leave it and let the orchestrator delegate it.",
    "If the work reveals a step nobody has planned yet, add it with",
    `${create}({ subject: \\"<the new step>\\", description: \\"<what it involves>\\" }) instead of doing it silently.`,
    `On failure: call ${get} for the task, then ${update}({ taskId: \\"<the task id>\\", description: \\"<its description>\\n${LOOP_FAILED_APPROACH_LABEL} <what you tried and why it failed>\\" })`,
    "so the next iteration does not repeat it, and leave the task's status alone.",
    "Terminate when done.",
  ].join(" ")

  return [
    "You orchestrate an autonomous loop: you delegate the work rather than",
    "doing it yourself. Each turn, follow these steps in order:",
    "",
    `1. Read the current plan: call ${list}({}).`,
    "   This chat's native task list is your ONLY durable state. Kanna keeps it",
    "   under one list id for the whole chat, so it survives the /clear between",
    "   turns and a server restart — there is no tracking file.",
    `2. Run the verify command (the ORACLE): call ${RUN_VERIFY_TOOL_NAME}({}).`,
    `   It runs \`${verifyCommand}\` from ${workdirPhrase} and returns its exit`,
    "   code, or the cached result when the working tree has not changed.",
    "3. Decide, using BOTH signals — the oracle is only a proxy, the plan is the",
    "   authority. Four cases:",
    "   (a) oracle exited 0 AND no task is pending or in progress → run the",
    "       TERMINAL CHECK before declaring victory: call",
    `       ${list}({}) again and scan EVERY task.`,
    "       Any task still pending or in progress → treat as case (b).",
    `       Only if the whole plan is exhausted: run \`git log --oneline -20\` in`,
    `       ${workdirPhrase} to count the commits, then print a loop-end summary:`,
    "       how many commits were made, what each one covers, and what the user",
    "       should do next (push, open a PR, review manually, etc.).",
    `       Then print "GOAL MET: ${goal}",`,
    `       call ${STOP_LOOP_TOOL_NAME}({}) and END THIS TURN. Do NOT call`,
    "       delegate_subagent.",
    "   (b) oracle exited 0 BUT the plan still lists real work — or the TERMINAL",
    "       CHECK found an unfinished task → the oracle is too weak to define",
    "       done. Print \"ORACLE TOO WEAK: <what the plan still lists>\", call",
    `       ${STOP_LOOP_TOOL_NAME}({}) and END THIS TURN so a human can tighten`,
    "       it. Do NOT declare the goal met, and do NOT delegate.",
    "   (c) oracle failed AND a task is pending → normal case, go to step 4.",
    "   (d) oracle failed BUT no task is pending → the plan ran out while the",
    "       goal is unmet. Write the next step yourself with",
    `       ${create}({ subject: "<one concrete next step>", description: "<what it involves>" })`,
    "       then go to step 4.",
    "4. If this turn began with a task-notification, do step 5 first.",
    "   Mark the task you are about to delegate as in progress with",
    `   ${update}({ taskId: "<id>", status: "in_progress" }), then`,
    "   delegate it with EXACTLY this call (the subagent is fixed by",
    "   configuration), making the ONE substitution marked below:",
    "",
    `     ${DELEGATE_SUBAGENT_TOOL_NAME}({`,
    `       subagent_id: "${subagentId}",`,
    "       run_in_background: true,",
    `       prompt: "${workerPrompt}",`,
    "     })",
    "",
    "   Replace `<the subject of the task you are delegating>` inside the leading",
    "   `[chunk: …]` marker with that task's subject, and name the task's id in",
    "   the prompt body wherever `<the task id>` appears. Those are the only",
    "   edits you make to that prompt — leave every other word verbatim.",
    "",
    "5. If THIS turn began with a task-notification, settle what it reports",
    "   before you re-delegate:",
    "   - INFRA (AUTH_REQUIRED, CAP_EXCEEDED, DEPTH_EXCEEDED, spawn failure):",
    "     the work was never attempted. Re-delegate the SAME task",
    "     unchanged and do NOT call stop_loop — Kanna disarms the loop itself",
    "     after repeated failures, so stopping here just costs a human round-trip.",
    "   - TIMEOUT (the run stalled): the worker started and may have left partial",
    `     work. Read \`git status\` and \`git log --oneline -5\` in ${workdirPhrase},`,
    `     add a "${LOOP_FAILED_APPROACH_LABEL} run stalled; <what it left behind>" line to the`,
    `     task's description with ${update}, then re-delegate the same task.`,
    "   - WORK (the worker ran and could not finish): record it by appending a",
    `     "${LOOP_FAILED_APPROACH_LABEL} <reason>" line to the task's description with ${update},`,
    "     then delegate a DIFFERENT approach to the same task.",
    "   - COMPLETED but the task is still in progress (a worker without the task",
    "     tools cannot record it): read the run's <result>. Mark the task",
    `     completed with ${update} only if the result says the task was finished`,
    "     and committed; otherwise set it back to pending.",
    "6. End your turn. Kanna will /clear your context and re-fire this exact",
    "   prompt after the worker completes. Your ONLY durable state is the native",
    "   task list — nothing you keep in your head survives.",
    "",
    "Rules:",
    "- You are the orchestrator. NEVER edit code yourself: do NOT use Edit,",
    "  Write, MultiEdit, or the Task/Agent tool. Kanna blocks these tools in",
    "  loop turns; attempting them wastes the turn.",
    `- Record progress ONLY through ${update}. A task's status is set, not`,
    "  appended, so completed work cannot pile up and be redone.",
    "- Exactly ONE delegate_subagent per turn, then END THE TURN immediately.",
    "",
    `Goal (for reference): ${goal}`,
    `Verify command: \`${verifyCommand}\``,
    `Work directory: ${workdirRel}`,
  ].join("\n")
}

export function extractOracleScriptPath(verifyCommand: string): string | null {
  for (const raw of verifyCommand.split(/\s+/)) {
    const token = raw.replace(/^["']|["']$/g, "")
    if (token.startsWith("-")) continue
    if (/\.(?:sh|bash)$/.test(token)) return token
  }
  return null
}

const WEAK_ORACLE_PATTERNS: readonly RegExp[] = [
  /(?:^|[^\w-])test\s+(?:!\s+)?-[defs]\b/gm,
  /\[\[?\s+(?:!\s+)?-[defs]\s/gm,
  /(?:^|[^\w-])grep\s+(?:-\w+\s+)*-\w*[qcL]\w*(?=\s|$)/gm,
  /(?:^|[^\w-])ls\s+[^\n;|&]*\/dev\/null/gm,
]

const STRONG_ORACLE_PATTERNS: readonly RegExp[] = [
  /\bbun\s+(?:run\s+)?(?:test|check|lint|typecheck)\b/,
  /\bvp\s+(?:test|lint|check)\b/,
  /\btask\s+\S*(?:check|test)\S*/,
  /\b(?:pnpm|npm|yarn)\s+(?:run\s+)?(?:test|check|lint|typecheck)\b/,
  /\b(?:vitest|jest|pytest|playwright|mocha|ava)\b/,
  /\bgo\s+test\b/,
  /\bcargo\s+(?:test|check)\b/,
  /\bmvn\s+(?:test|verify)\b/,
  /\bmake\s+(?:test|check)\b/,
  /\btsc\b/,
  /\beslint\b/,
]

const WEAK_MARKER_SOFT_LIMIT = 3

export interface OracleAuditInput {
  verifyCommand: string
  scriptPath: string | null
  scriptContent: string | null
}

export function auditOracle(input: OracleAuditInput): string[] {
  if (input.scriptPath !== null && input.scriptContent === null) {
    return [
      `verify script ${input.scriptPath} could not be read at arm time, so its strength was`
      + " not audited — make sure it asserts behavior (tests), not file existence or greps.",
    ]
  }
  const text = input.scriptContent ?? input.verifyCommand
  const weak = WEAK_ORACLE_PATTERNS.reduce((n, p) => n + [...text.matchAll(p)].length, 0)
  if (weak === 0) return []
  const strong = STRONG_ORACLE_PATTERNS.some((p) => p.test(text))
  if (!strong) {
    return [
      `the oracle contains ${weak} file-existence/grep check(s) and no test-runner invocation,`
      + " so it can pass without the behavior existing. Prefer a RED test in the repo:"
      + " a grep is satisfied by an import line; a test is not.",
    ]
  }
  if (weak >= WEAK_MARKER_SOFT_LIMIT) {
    return [
      `the oracle gates its test run behind ${weak} file-existence/grep markers. Markers can`
      + " pass without behavior — make sure the suite itself contains RED tests for the"
      + " remaining work; a green legacy suite proves nothing about new work.",
    ]
  }
  return []
}

export function validateLoopSetup(
  input: LoopSetupInput,
  cwd: string,
  context: LoopSetupContext,
): LoopSetupValidation {
  const errors: string[] = []
  let workerProvider: AgentProvider | null = null

  if (!isNonBlankString(input.goal)) {
    errors.push("goal is required and must be a non-empty string")
  }

  if (!isNonBlankString(input.verifyCommand)) {
    errors.push("verifyCommand is required and must be a non-empty string")
  } else if (!shellCommandIsParseable(input.verifyCommand)) {
    errors.push("verifyCommand is not a parseable shell command (unmatched quotes / empty)")
  }

  if (input.chunkHint !== undefined && typeof input.chunkHint !== "string") {
    errors.push("chunkHint must be a string when provided")
  }

  const requestedSubagentId = isNonBlankString(input.subagentId)
    ? input.subagentId.trim()
    : (context.defaultLoopSubagentId ?? null)
  if (!requestedSubagentId) {
    errors.push("subagentId is required: pass it explicitly or set a default loop subagent in Settings")
  } else {
    const worker = context.roster.find((s) => s.id === requestedSubagentId)
    if (!worker) {
      errors.push(`subagentId "${requestedSubagentId}" is not a known subagent`)
    } else {
      workerProvider = worker.provider
      if (worker.triggerMode === "manual") {
        errors.push(
          `subagent "${worker.name}" is manual-trigger and cannot be driven by a loop:`
          + " the loop delegates automatically, with no @-mention to authorize it."
          + " Switch it to auto in Settings → Subagents, or pick an auto subagent.",
        )
      }
    }
  }

  let workdirAbs = cwd
  if (input.workdir !== undefined) {
    if (!isNonBlankString(input.workdir) || !path.isAbsolute(input.workdir)) {
      errors.push("workdir must be a non-empty absolute path when provided")
    } else {
      workdirAbs = path.normalize(input.workdir.trim())
    }
  }

  const parallelism = input.parallelism ?? 1
  if (!Number.isInteger(parallelism) || parallelism < 1 || parallelism > MAX_PARALLELISM) {
    errors.push(`parallelism must be an integer between 1 and ${MAX_PARALLELISM}`)
  }

  if (input.timeBudgetMinutes !== undefined) {
    const violation = boundViolation(TIME_BUDGET_MINUTES_BOUND, input.timeBudgetMinutes)
    if (violation !== null) errors.push(violation)
  }

  if (errors.length > 0) return { ok: false, errors }
  if (requestedSubagentId === null || workerProvider === null) return { ok: false, errors: ["internal: subagentId unresolved"] }
  const subagentId = requestedSubagentId
  const workdirRel = workdirAbs === cwd ? "." : (path.relative(cwd, workdirAbs) || ".")

  const chunkHint = input.chunkHint?.trim() ? input.chunkHint.trim() : null
  const goal = input.goal.trim()
  const verifyCommand = input.verifyCommand.trim()
  const integrationBranch = isNonBlankString(input.integrationBranch)
    ? input.integrationBranch.trim()
    : DEFAULT_INTEGRATION_BRANCH
  const prompt = renderLoopPrompt({
    goal,
    verifyCommand,
    subagentId,
    workerProvider,
    parallelism,
    workdirRel,
    integrationBranch,
  })

  const invariants = parallelism > 1 ? LOOP_PARALLEL_STEP_INVARIANTS : LOOP_STEP_INVARIANTS
  const requiredSubstrings: readonly string[] = [
    verifyCommand,
    subagentId,
    ...invariants.flatMap((step) => step.requires),
  ]
  const missing = requiredSubstrings.filter((s) => !prompt.includes(s))
  if (missing.length > 0) {
    return {
      ok: false,
      errors: [`internal: rendered template is missing required clauses: ${missing.join(", ")}`],
    }
  }

  return {
    ok: true,
    resolved: {
      goal,
      verifyCommand,
      workdirAbs,
      workdirRel,
      chunkHint,
      subagentId,
      parallelism,
      integrationBranch,
      timeBudgetMinutes: input.timeBudgetMinutes ?? null,
      prompt,
    },
  }
}

export const __testing = { renderLoopPrompt }
