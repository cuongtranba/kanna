
import { type AgentProvider, type ChatAttachment, type QueuedChatMessage } from "#shared/types.ts"
import { splitClaudeApiModelId, type ModelOptions } from "#shared/provider-model-types.ts"
import { CRON_TIME_BUDGET_ERROR_CODE, cronJobAsRunIn, cronJobRunProvider, hasActiveRun, type CronJobChat, type CronJobSnapshot, type CronRunSnapshot, type CronRunTag } from "#shared/cron/types.ts"
import { parseBuiltinCommand } from "#shared/builtin-commands.ts"
import { renderHarnessProblemRetryNote, unattendedFraming } from "#shared/harness-problem.ts"
import { harnessOf, type HarnessProfile } from "#shared/harness-profile.ts"
import type { SendMessageOptions } from "#server/claude-turn-starter-types.ts"
import { chatAutomationEnvelope } from "#server/auto-continue/events.ts"
import { deriveLoopState } from "#server/auto-continue/read-model.ts"
import { deriveCronJobs, findRunningCronRuns } from "#server/cron/read-model.ts"
import { emitCronEvent, appendCronEntry, type CronCommandDeps } from "#server/cron/commands.ts"
import type { CoalescedSkipReason, CronSkipCoalescerPort } from "#server/cron/skip-coalescer.ts"
import type { CronBudgetWatch } from "#server/cron/budget-watch.ts"

export interface CronFireDeps extends CronCommandDeps {
  store: CronCommandDeps["store"] & { getProject(projectId: string): { harness?: HarnessProfile } | null | undefined }
  skipCoalescer: CronSkipCoalescerPort
  budgetWatch: CronBudgetWatch
  getChatRecord(chatId: string): ({ projectId: string } & CronJobChat) | null
  setChatEnvironment(chatId: string, environmentId: string): Promise<void>
  isChatBusy(chatId: string): boolean
  holdsBackgroundWork(chatId: string): boolean
  clearChatContext(chatId: string): Promise<void>
  resetChatTaskList(chatId: string): Promise<void>
  createChat(projectId: string): Promise<{ id: string }>
  enqueueMessage(
    chatId: string,
    content: string,
    attachments: ChatAttachment[],
    options?: SendMessageOptions,
  ): Promise<QueuedChatMessage>
  maybeStartNextQueuedMessage(chatId: string): Promise<boolean>
  onChatSpawned?(originChatId: string, spawnedChatId: string): void
}

export type CronFireOutcome = "fired" | "unavailable" | "skipped"

export async function fireCronJob(deps: CronFireDeps, chatId: string, jobId: string, note?: string): Promise<CronFireOutcome> {
  const now = deps.now()
  if (!deps.getChatRecord(chatId)) return "unavailable"

  const jobs = deriveCronJobs(deps.store.getAutoContinueEvents(chatId), chatId, now)
  let job = jobs.find((candidate) => candidate.jobId === jobId)
  if (!job || job.paused) return "unavailable"

  if (hasActiveRun(job)) {
    const stale = latestRealRun(job)
    const runChatId = stale?.spawnedChatId ?? chatId
    if (stale && !deps.isChatBusy(runChatId)) {
      await emitCronEvent(deps, {
        ...chatAutomationEnvelope(chatId, jobId, now),
        kind: "cron_run_outcome",
        runId: stale.runId,
        ok: false,
        errorCode: "orphaned",
      })
      job = deriveCronJobs(deps.store.getAutoContinueEvents(chatId), chatId, now)
        .find((candidate) => candidate.jobId === jobId)
      if (!job) return "unavailable"
    } else {
      await skip(deps, chatId, jobId, "previous_run_active")
      return "skipped"
    }
  }

  const projectBudget = harnessOf(deps.store.getProject(deps.getChatRecord(chatId)?.projectId ?? "")).unattendedTimeBudgetMinutes
  if (job.timeBudgetMinutes === undefined && projectBudget !== undefined) {
    job = { ...job, timeBudgetMinutes: projectBudget }
  }

  if (job.mode === "inline") {
    if (deps.isChatBusy(chatId)) {
      await skip(deps, chatId, jobId, "chat_busy")
      return "skipped"
    }
    if (deps.holdsBackgroundWork(chatId)) {
      await skip(deps, chatId, jobId, "background_work_pending")
      return "skipped"
    }
    await flushSkipStreak(deps, chatId, jobId)
    if (job.environmentId !== undefined) await deps.setChatEnvironment(chatId, job.environmentId)
    await deps.clearChatContext(chatId)
    if (deriveLoopState(deps.store.getAutoContinueEvents(chatId), chatId) === null) {
      await deps.resetChatTaskList(chatId)
    }
    const runId = newRunId()
    await emitCronEvent(deps, {
      ...chatAutomationEnvelope(chatId, jobId, deps.now()),
      kind: "cron_run_started",
      runId,
    })
    const tag: CronRunTag = { jobId, runId, originChatId: chatId }
    const chatProvider = deps.getChatRecord(chatId)?.provider ?? null
    await deps.enqueueMessage(chatId, cronRunPrompt(job, chatProvider, note), [], cronRunOptions(job, tag, chatProvider))
    watchBudget(deps, job, runId, chatId)
    await deps.maybeStartNextQueuedMessage(chatId)
    return "fired"
  }

  const project = deps.getChatRecord(chatId)
  if (!project) return "unavailable"
  await flushSkipStreak(deps, chatId, jobId)
  const spawned = await deps.createChat(project.projectId)
  const { environmentId } = cronJobAsRunIn(job, project)
  if (environmentId !== undefined) await deps.setChatEnvironment(spawned.id, environmentId)
  try {
    deps.onChatSpawned?.(chatId, spawned.id)
  } catch {
  }
  const runId = newRunId()
  const firedAt = deps.now()
  await emitCronEvent(deps, {
    ...chatAutomationEnvelope(chatId, jobId, firedAt),
    kind: "cron_run_started",
    runId,
    spawnedChatId: spawned.id,
  })
  await appendCronEntry(deps, chatId, {
    kind: "cron_run",
    jobId,
    runId,
    instruction: job.instruction,
    spawnedChatId: spawned.id,
    firedAt,
  })
  const tag: CronRunTag = { jobId, runId, originChatId: chatId }
  await deps.enqueueMessage(spawned.id, cronRunPrompt(job, project.provider, note), [], cronRunOptions(job, tag, project.provider))
  watchBudget(deps, job, runId, spawned.id)
  await deps.maybeStartNextQueuedMessage(spawned.id)
  deps.emitStateChange(spawned.id)
  return "fired"
}

export async function recordCronTurnOutcome(
  deps: CronCommandDeps & Pick<CronFireDeps, "budgetWatch">,
  tag: CronRunTag,
  outcome: "finished" | "failed" | "cancelled",
): Promise<void> {
  const { cutForBudget } = deps.budgetWatch.finish(tag.runId)
  await emitCronEvent(deps, {
    ...chatAutomationEnvelope(tag.originChatId, tag.jobId, deps.now()),
    kind: "cron_run_outcome",
    runId: tag.runId,
    ok: outcome === "finished",
    ...(outcome === "finished" ? {} : { errorCode: cronFailureCode(outcome, cutForBudget) }),
  })
}

function cronFailureCode(outcome: "failed" | "cancelled", cutForBudget: boolean): string {
  if (cutForBudget) return CRON_TIME_BUDGET_ERROR_CODE
  return outcome === "cancelled" ? "cancelled" : "error"
}

function watchBudget(deps: CronFireDeps, job: CronJobSnapshot, runId: string, runChatId: string): void {
  if (job.timeBudgetMinutes === undefined) return
  deps.budgetWatch.expect({ runId, chatId: runChatId, budgetMinutes: job.timeBudgetMinutes })
}

export async function reconcileCronRunsAtBoot(
  deps: CronCommandDeps & {
    getQueuedMessages: (chatId: string) => ReadonlyArray<{ cronRun?: { runId: string } }>
  },
  missed: ReadonlyArray<{ chatId: string; jobId: string; missedCount: number }>,
  chatIds: readonly string[],
): Promise<void> {
  for (const entry of missed) {
    await emitCronEvent(deps, {
      ...chatAutomationEnvelope(entry.chatId, entry.jobId, deps.now()),
      kind: "cron_run_skipped",
      reason: "server_offline",
      missedCount: entry.missedCount,
    })
    await appendCronEntry(deps, entry.chatId, {
      kind: "cron_run_skipped",
      jobId: entry.jobId,
      reason: "server_offline",
      missedCount: entry.missedCount,
    })
  }

  for (const chatId of chatIds) {
    const now = deps.now()
    for (const run of findRunningCronRuns(deps.store.getAutoContinueEvents(chatId), chatId)) {
      const runChatId = run.spawnedChatId ?? chatId
      const isQueued = deps.getQueuedMessages(runChatId).some((msg) => msg.cronRun?.runId === run.runId)
      if (isQueued) continue
      await emitCronEvent(deps, {
        ...chatAutomationEnvelope(chatId, run.jobId, now),
        kind: "cron_run_outcome",
        runId: run.runId,
        ok: false,
        errorCode: "orphaned",
      })
    }
  }
}

async function skip(
  deps: CronFireDeps,
  chatId: string,
  jobId: string,
  reason: CoalescedSkipReason,
): Promise<void> {
  const now = deps.now()
  const record = deps.skipCoalescer.record(chatId, jobId, reason, now)
  if (!record) return
  await writeSkip(deps, chatId, jobId, record.reason, record.count)
}

async function flushSkipStreak(deps: CronFireDeps, chatId: string, jobId: string): Promise<void> {
  const record = deps.skipCoalescer.flushPending(chatId, jobId, deps.now())
  if (!record) return
  await writeSkip(deps, chatId, jobId, record.reason, record.count)
}

async function writeSkip(
  deps: CronFireDeps,
  chatId: string,
  jobId: string,
  reason: CoalescedSkipReason,
  count: number,
): Promise<void> {
  const missed = count > 1 ? { missedCount: count } : {}
  await emitCronEvent(deps, {
    ...chatAutomationEnvelope(chatId, jobId, deps.now()),
    kind: "cron_run_skipped",
    reason,
    ...missed,
  })
  await appendCronEntry(deps, chatId, { kind: "cron_run_skipped", jobId, reason, ...missed })
}

function cronRunPrompt(job: CronJobSnapshot, chatProvider: AgentProvider | null, note?: string): string {
  if (parseBuiltinCommand(job.instruction) !== null) return job.instruction
  const framing = unattendedFraming("cron", cronJobRunProvider(job, chatProvider), job.timeBudgetMinutes)
  return [job.instruction, ...(note === undefined ? [] : [renderHarnessProblemRetryNote(note)]), framing].join("\n\n")
}

function cronRunOptions(job: CronJobSnapshot, cronRun: CronRunTag, chatProvider: AgentProvider | null): SendMessageOptions {
  if (job.model === undefined && job.modelOptions === undefined) return { cronRun }
  const split = job.model !== undefined ? splitClaudeApiModelId(job.model) : null
  const modelOptions: ModelOptions | undefined =
    split?.contextWindow === "1m"
      ? { ...job.modelOptions, claude: { ...job.modelOptions?.claude, contextWindow: "1m" } }
      : job.modelOptions
  return {
    cronRun,
    ...(split ? { model: split.modelId, provider: cronJobRunProvider(job, chatProvider) } : {}),
    ...(modelOptions !== undefined ? { modelOptions } : {}),
  }
}

function latestRealRun(job: CronJobSnapshot): CronRunSnapshot | null {
  for (const run of job.recentRuns) {
    if (run.status !== "skipped") return run
  }
  return null
}

function newRunId(): string {
  return `run-${crypto.randomUUID().slice(0, 8)}`
}
