
import type { TranscriptEntry } from "#shared/types.ts"
import type { Subagent, AgentProvider } from "#shared/types.ts"
import { loopFailureBudget } from "#shared/loop-progress.ts"
import { loopTimeBudgetNotice, loopTimeBudgetSpentNotice, timeBudgetSpent } from "#shared/run-time.ts"
import type { LoopDisarmReason } from "#shared/transcript-types.ts"
import { AUTO_CONTINUE_EVENT_VERSION, type ChatAutomationEvent } from "#server/auto-continue/events.ts"
import { deriveChatSchedules, deriveLastLoopSpec, deriveLoopState, type LoopSpec, type LoopState } from "#server/auto-continue/read-model.ts"
import { clearClaudeSessionContext } from "#server/claude-context-commands.ts"
import { timestamped } from "#shared/transcript-entry.ts"
import { composeLoopWakePrompt, type LoopRunLiveness } from "#server/loop-wake-prompt.ts"
import { currentNativeTasks, type ChatTaskProjection } from "#shared/chat-tasks/read-model.ts"
import { buildTaskNotification, exceedsTaskNotificationResult, resolveSpawnPaths } from "#server/claude-session-config.ts"
import {
  auditOracle,
  extractOracleScriptPath,
  validateLoopSetup,
  type LoopSetupInput,
} from "#server/loop-template.ts"
import type { RunVerifyArgs, RunVerifyResult } from "#server/loop-verify-io.adapter.ts"
import type { BackgroundRunOutcome } from "#server/subagent-orchestrator.ts"
import type { ClaudeSessionState } from "#server/claude-session-state.ts"
import type { ArmedLoopInfo, SetupLoopHandlerResult } from "#server/kanna-mcp.ts"
import type { ChatRecord } from "#server/events.ts"
import { log } from "#shared/log.ts"
import { CLAUDE_TASK_CREATE_TOOL_NAME, CLAUDE_TASK_LIST_TOOL_NAME } from "#shared/tools.ts"
import { withSpan } from "#server/observability.ts"
import { harnessOf, type HarnessProfile } from "#shared/harness-profile.ts"


interface LoopCommandStore {
  getChat(chatId: string): Pick<ChatRecord, "id" | "projectId" | "stackBindings"> | null
  getProject(projectId: string): { localPath: string; id: string; harness?: HarnessProfile } | null
  getAutoContinueEvents(chatId: string): ChatAutomationEvent[]
  setSessionTokenForProvider(chatId: string, provider: AgentProvider, token: string | null): Promise<void>
  appendMessage(chatId: string, entry: TranscriptEntry): Promise<void>
  listAutoContinueChats(): string[]
  getQueuedMessages(chatId: string): readonly { id: string }[]
  getSubagentRuns(chatId: string): Record<string, { status: string }>
}


export interface LoopCommandDeps {
  store: LoopCommandStore

  claudeSessions: Pick<Map<string, ClaudeSessionState>, "get">

  activeTurns: { has(chatId: string): boolean }

  startingTurns: { has(chatId: string): boolean }

  pendingTools: { has(chatId: string): boolean }

  hasLiveWorkflow: (chatId: string) => boolean

  getSubagents(): Subagent[]

  getAppSettingsSnapshot(): {
    subagentRuntime?: {
      defaultLoopSubagentId?: string | null
    } | null
  }

  closeClaudeSession(chatId: string, session: ClaudeSessionState): void

  now(): number

  emitAutoContinueEvent(event: ChatAutomationEvent): Promise<void>

  isWorktreeOfSameRepo(projectCwd: string, workdir: string): Promise<boolean>

  currentBranchName(workdir: string): Promise<string | null>

  runVerifyCommand(args: RunVerifyArgs): Promise<RunVerifyResult>

  readOracleScript(workdirAbs: string, scriptPath: string): Promise<string | null>

  writeSubagentReply(args: { projectId: string; chatId: string; runId: string; text: string }): Promise<string>

  isLoopArmed(chatId: string): LoopState | null

  isChatBusy(chatId: string): boolean

  getChatTaskProjection(chatId: string): ChatTaskProjection
}



export { MAX_CONSECUTIVE_LOOP_FAILURES } from "#shared/loop-progress.ts"

const ARM_VERIFY_TIMEOUT_MS = 300_000

async function clearMainContext(deps: LoopCommandDeps, chatId: string): Promise<void> {
  await clearClaudeSessionContext(deps, chatId)
  await deps.store.appendMessage(chatId, timestamped({ kind: "context_cleared" }))
}

export async function enqueueSystemWake(
  deps: LoopCommandDeps,
  chatId: string,
  prompt: string,
  options: { clearContext: boolean },
): Promise<void> {
  if (options.clearContext) await clearMainContext(deps, chatId)
  const now = deps.now()
  await deps.emitAutoContinueEvent({
    v: AUTO_CONTINUE_EVENT_VERSION,
    kind: "auto_continue_accepted",
    timestamp: now,
    chatId,
    scheduleId: crypto.randomUUID(),
    scheduledAt: now,
    tz: "system",
    source: "subagent_background",
    resetAt: now,
    detectedAt: now,
    prompt,
  })
}

async function appendLoopDisarmedCard(
  deps: LoopCommandDeps,
  chatId: string,
  reason: Exclude<LoopDisarmReason, "chat_deleted">,
  armed: Pick<LoopState, "workdirAbs"> | null,
): Promise<void> {
  await deps.store.appendMessage(chatId, timestamped({
    kind: "loop_disarmed",
    reason,
    resumable: true,
    ...(armed?.workdirAbs != null ? { workdirAbs: armed.workdirAbs } : {}),
  }))
}

async function disarmLoopByHost(
  deps: LoopCommandDeps,
  chatId: string,
  runId: string,
  reason: "repeated_failures" | "time_budget",
  wakeText: string,
): Promise<void> {
  try {
    const armed = isLoopArmed(deps, chatId)
    await deps.emitAutoContinueEvent({
      v: AUTO_CONTINUE_EVENT_VERSION,
      kind: "loop_disarmed",
      timestamp: deps.now(),
      chatId,
      scheduleId: crypto.randomUUID(),
      reason,
    })
    await appendLoopDisarmedCard(deps, chatId, reason, armed)
    await enqueueSystemWake(deps, chatId, wakeText, { clearContext: true })
  } catch (err) {
    log.warn(`[kanna] disarmLoopByHost failed`, { chatId, runId, reason, err })
  }
}

export function disarmFailingLoop(
  deps: LoopCommandDeps,
  chatId: string,
  runId: string,
  failures: number,
  notification: string,
): Promise<void> {
  return disarmLoopByHost(
    deps,
    chatId,
    runId,
    "repeated_failures",
    `${notification}\n\nThe loop has been DISARMED automatically after ${failures}`
      + " consecutive failed iterations. Do not re-arm it blindly: report the failure"
      + " reason above to the user and say what needs fixing first.",
  )
}

export function loopTimeNotice(deps: Pick<LoopCommandDeps, "now">, armed: Pick<LoopState, "armedAt" | "timeBudgetMinutes">): string | null {
  return armed.timeBudgetMinutes === null ? null : loopTimeBudgetNotice(armed.timeBudgetMinutes, deps.now() - armed.armedAt)
}

export async function disarmLoopIfOverBudget(
  deps: LoopCommandDeps,
  chatId: string,
  runId: string,
  notification: string,
  armed: Pick<LoopState, "armedAt" | "timeBudgetMinutes">,
): Promise<boolean> {
  if (armed.timeBudgetMinutes === null) return false
  const elapsedMs = deps.now() - armed.armedAt
  if (!timeBudgetSpent(armed.timeBudgetMinutes, elapsedMs)) return false
  await disarmLoopByHost(
    deps,
    chatId,
    runId,
    "time_budget",
    `${notification}\n\nThe loop has been DISARMED automatically: `
      + `${loopTimeBudgetSpentNotice(armed.timeBudgetMinutes, elapsedMs)}.`
      + " Do not re-arm it on your own: read the task list, tell the user what was finished"
      + " and what remains, and let them decide whether to resume.",
  )
  return true
}

export async function deliverSubagentToMain(
  deps: LoopCommandDeps,
  chatId: string,
  runId: string,
  outcome: BackgroundRunOutcome,
): Promise<void> {
  if (!deps.store.getChat(chatId)) return
  return withSpan(
    "kanna.loop.wake.deliver",
    { "kanna.chat_id": chatId, "kanna.run_id": runId, "kanna.outcome": outcome.status },
    () => deliverSubagentToMainInner(deps, chatId, runId, outcome),
  )
}

function describeLastPlan(spec: LoopSpec | null): string {
  if (spec === null) return ""
  return ` This chat's most recent loop recorded its plan in this chat's native task list;`
    + ` read what it completed and left with \`${CLAUDE_TASK_LIST_TOOL_NAME}\`.`
}

async function saveCutReply(
  deps: LoopCommandDeps,
  chatId: string,
  runId: string,
  outcome: BackgroundRunOutcome,
): Promise<string | null> {
  if (outcome.status !== "completed" || !exceedsTaskNotificationResult(outcome.text)) return null
  const chat = deps.store.getChat(chatId)
  if (!chat) return null
  try {
    return await deps.writeSubagentReply({ projectId: chat.projectId, chatId, runId, text: outcome.text })
  } catch (err) {
    log.warn(`[kanna] saving a cut subagent reply failed`, { chatId, runId, err })
    return null
  }
}

async function deliverSubagentToMainInner(
  deps: LoopCommandDeps,
  chatId: string,
  runId: string,
  outcome: BackgroundRunOutcome,
): Promise<void> {

  const armed = isLoopArmed(deps, chatId)
  const notification = buildTaskNotification(runId, outcome, {
    includeResult: !armed,
    fullResultPath: armed ? null : await saveCutReply(deps, chatId, runId, outcome),
  })

  let failuresAfterThisRun = 0
  if (armed) {
    const ok = outcome.status === "completed"
    failuresAfterThisRun = ok ? 0 : armed.consecutiveFailures + 1
    try {
      await deps.emitAutoContinueEvent({
        v: AUTO_CONTINUE_EVENT_VERSION,
        kind: "loop_run_outcome",
        timestamp: deps.now(),
        chatId,
        scheduleId: crypto.randomUUID(),
        ok,
        errorCode: outcome.status === "failed" ? outcome.errorCode : undefined,
      })
    } catch (err) {
      log.warn(`[kanna] loop_run_outcome emit failed`, { chatId, runId, err })
    }
  }

  if (armed && failuresAfterThisRun >= loopFailureBudget(armed.parallelism)) {
    await disarmFailingLoop(deps, chatId, runId, failuresAfterThisRun, notification)
    return
  }

  if (armed && await disarmLoopIfOverBudget(deps, chatId, runId, notification, armed)) return

  let prompt: string
  if (armed) {
    prompt = composeLoopWakePrompt({
      notice: notification,
      prompt: armed.prompt,
      tasks: currentNativeTasks(deps.getChatTaskProjection(chatId)),
      runLiveness: (ownerRunId) => runLiveness(deps, chatId, ownerRunId),
      timeNotice: loopTimeNotice(deps, armed),
    })
  } else {
    const plan = describeLastPlan(
      deriveLastLoopSpec(deps.store.getAutoContinueEvents(chatId), chatId),
    )
    const next = outcome.status === "completed"
      ? "decide the next action."
      : "decide whether to retry, try another approach, or stop."
    prompt = `${notification}\n\n${`${plan} Then ${next}`.trim()}`
  }

  try {
    await enqueueSystemWake(deps, chatId, prompt, { clearContext: armed !== null })
  } catch (err) {
    log.warn(`[kanna] deliverSubagentToMain failed`, { chatId, runId, err })
  }
}

function runLiveness(deps: LoopCommandDeps, chatId: string, runId: string): LoopRunLiveness {
  const run = deps.store.getSubagentRuns(chatId)[runId]
  if (!run) return "unknown"
  return run.status === "running" ? "running" : "finished"
}

function seedPlanPrompt(chunkHint: string | null, prompt: string, timeNotice: string | null): string {
  if (chunkHint === null && timeNotice === null) return prompt
  const subject = JSON.stringify(chunkHint)
  return [
    ...(timeNotice === null ? [] : [timeNotice]),
    ...(chunkHint === null ? [] : [
      `Before step 1, seed the plan: if ${CLAUDE_TASK_LIST_TOOL_NAME}({}) shows no task with the subject ${subject},`,
      `create it with ${CLAUDE_TASK_CREATE_TOOL_NAME}({ subject: ${subject}, description: ${subject} }).`,
    ]),
    "",
    prompt,
  ].join("\n")
}

async function withResolvedIntegrationBranch(
  deps: LoopCommandDeps,
  input: LoopSetupInput,
  chatCwd: string,
): Promise<LoopSetupInput> {
  if ((input.parallelism ?? 1) <= 1) return input
  if (input.integrationBranch && input.integrationBranch.trim().length > 0) return input
  const branch = await deps.currentBranchName(input.workdir ?? chatCwd)
  return branch === null ? input : { ...input, integrationBranch: branch }
}

export async function setupLoop(
  deps: LoopCommandDeps,
  args: {
    chatId: string
    input: LoopSetupInput
  },
): Promise<SetupLoopHandlerResult> {
  const chat = deps.store.getChat(args.chatId)
  if (!chat) return { ok: false, errors: [`chat ${args.chatId} not found`] }
  const project = deps.store.getProject(chat.projectId)
  if (!project) return { ok: false, errors: [`project ${chat.projectId} not found`] }

  const chatCwd = resolveSpawnPaths(chat, project.localPath).cwd

  const branched = await withResolvedIntegrationBranch(deps, args.input, chatCwd)
  const budgetMinutes = branched.timeBudgetMinutes ?? harnessOf(project).unattendedTimeBudgetMinutes
  const input = budgetMinutes === undefined ? branched : { ...branched, timeBudgetMinutes: budgetMinutes }

  const validation = validateLoopSetup(input, chatCwd, {
    roster: deps.getSubagents().map((s) => ({ id: s.id, name: s.name, triggerMode: s.triggerMode, provider: s.provider })),
    defaultLoopSubagentId: deps.getAppSettingsSnapshot().subagentRuntime?.defaultLoopSubagentId ?? null,
  })
  if (!validation.ok) return { ok: false, errors: validation.errors }

  const resolved = validation.resolved

  if (resolved.workdirAbs !== chatCwd) {
    const sameRepo = await deps.isWorktreeOfSameRepo(project.localPath, resolved.workdirAbs)
    if (!sameRepo) {
      return {
        ok: false,
        errors: [
          `workdir ${resolved.workdirAbs} is not this project's checkout or a git worktree of it`,
        ],
      }
    }
  }

  const unfinished = currentNativeTasks(deps.getChatTaskProjection(args.chatId))
    .filter((task) => task.status !== "completed")
  if (unfinished.length > 0 && args.input.force !== true) {
    const names = unfinished.slice(0, 5).map((task) => `#${task.nativeId} ${task.subject}`).join("; ")
    return {
      ok: false,
      errors: [
        `this chat's native task list still has ${String(unfinished.length)} unfinished task(s) from an earlier`
        + ` plan (${names}), as last observed. Arming over them would mix two plans in one list. Finish or`
        + " delete them with TaskUpdate, or pass force: true to arm anyway.",
      ],
    }
  }

  const armCheck = await deps.runVerifyCommand({
    command: resolved.verifyCommand,
    cwd: resolved.workdirAbs,
    timeoutMs: ARM_VERIFY_TIMEOUT_MS,
  })
  if (armCheck.exitCode === 0 && args.input.force !== true) {
    return {
      ok: false,
      errors: [
        "the verify command already exits 0, so the loop would declare GOAL MET on its"
        + " first iteration without doing any work. Either the goal is already met, or"
        + " the oracle is too weak to define it — tighten the command (prefer a test in"
        + " the repo over a grep), or pass force: true if this is intentional.",
      ],
    }
  }

  const scriptPath = extractOracleScriptPath(resolved.verifyCommand)
  const scriptContent = scriptPath === null
    ? null
    : await deps.readOracleScript(resolved.workdirAbs, scriptPath)
  const oracleWarnings = auditOracle({
    verifyCommand: resolved.verifyCommand,
    scriptPath,
    scriptContent,
  })
  try {
    await clearMainContext(deps, args.chatId)
    const armedAt = deps.now()
    await deps.emitAutoContinueEvent({
      v: AUTO_CONTINUE_EVENT_VERSION,
      kind: "loop_armed",
      timestamp: armedAt,
      chatId: args.chatId,
      scheduleId: crypto.randomUUID(),
      subagentId: resolved.subagentId,
      prompt: resolved.prompt,
      verifyCommand: resolved.verifyCommand,
      workdirAbs: resolved.workdirAbs,
      parallelism: resolved.parallelism,
      ...(resolved.timeBudgetMinutes === null ? {} : { timeBudgetMinutes: resolved.timeBudgetMinutes }),
    })
    const timeNotice = loopTimeNotice(deps, { armedAt, timeBudgetMinutes: resolved.timeBudgetMinutes })
    await enqueueSystemWake(deps, args.chatId, seedPlanPrompt(resolved.chunkHint, resolved.prompt, timeNotice), { clearContext: false })
  } catch (err) {
    return {
      ok: false,
      errors: [`enqueue failed: ${err instanceof Error ? err.message : String(err)}`],
    }
  }

  return {
    ok: true,
    oracleWarnings,
    prompt: resolved.prompt,
  }
}

export function isLoopArmed(deps: LoopCommandDeps, chatId: string): LoopState | null {
  return deriveLoopState(deps.store.getAutoContinueEvents(chatId), chatId)
}

export function toArmedLoopInfo(state: LoopState | null): ArmedLoopInfo | null {
  if (!state) return null
  return {
    verifyCommand: state.verifyCommand,
    workdirAbs: state.workdirAbs,
    parallelism: state.parallelism,
  }
}

export async function stopLoop(
  deps: LoopCommandDeps,
  chatId: string,
  reason: "goal_met" | "user_send" | "chat_deleted",
): Promise<void> {
  const armed = isLoopArmed(deps, chatId)
  if (!armed) return
  await deps.emitAutoContinueEvent({
    v: AUTO_CONTINUE_EVENT_VERSION,
    kind: "loop_disarmed",
    timestamp: deps.now(),
    chatId,
    scheduleId: crypto.randomUUID(),
    reason,
  })

  if (reason === "chat_deleted") return
  try {
    await appendLoopDisarmedCard(deps, chatId, reason, armed)
  } catch (err) {
    log.warn("[kanna] loop_disarmed card append failed", { chatId, err })
  }
}

export function listLiveSchedules(deps: LoopCommandDeps, chatId: string): string[] {
  const { schedules } = deriveChatSchedules(deps.store.getAutoContinueEvents(chatId), chatId)
  return Object.values(schedules)
    .filter((s) => s.state === "proposed" || s.state === "scheduled")
    .map((s) => s.scheduleId)
    .sort()
}
