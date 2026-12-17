import { AUTO_CONTINUE_EVENT_VERSION } from "#server/auto-continue/events.ts"

import { deriveChatSchedules, deriveLastLoopSpec } from "#server/auto-continue/read-model.ts"
import {
  disarmFailingLoop,
  disarmLoopIfOverBudget,
  enqueueSystemWake,
  loopTimeNotice,
  type LoopCommandDeps,
} from "#server/claude-loop-commands.ts"
import { loopFailureBudget } from "#shared/loop-progress.ts"
import { log } from "#shared/log.ts"
import { addCounter, LOOP_WAKE_RECOVERED } from "#server/observability.ts"

export async function recoverArmedLoopWakes(deps: LoopCommandDeps): Promise<string[]> {
  const recovered: string[] = []
  for (const chatId of deps.store.listAutoContinueChats()) {
    try {
      if (await rearmLoopWakeIfLost(deps, chatId, "server_restart")) recovered.push(chatId)
    } catch (err) {
      log.warn("[kanna] armed-loop wake recovery failed", { chatId, err })
    }
  }
  return recovered
}

type RearmReason = "server_restart" | "orchestrator_turn_failed" | "user_resume"

const REARM_NOTICE: Record<RearmReason, string> = {
  server_restart:
    "The server was restarted while your loop's wake was in flight, so the"
    + " previous background run's outcome may be missing from the plan."
    + " Re-read the task list and continue from what it records.",
  user_resume:
    "The loop was disarmed and then resumed, so the previous background run's"
    + " outcome may be missing from the plan."
    + " Re-read the task list and continue from what it records.",
  orchestrator_turn_failed:
    "Your previous loop turn ended in an error before it could delegate any"
    + " work, so the loop was left with nothing to wake it. The plan is"
    + " unchanged. Re-read the task list and continue from what it records.",
}

async function rearmLoopWakeIfLost(
  deps: LoopCommandDeps,
  chatId: string,
  reason: RearmReason,
): Promise<boolean> {
  const armed = deps.isLoopArmed(chatId)
  if (!armed) return false
  if (deps.isChatBusy(chatId)) return false
  if (deps.store.getQueuedMessages(chatId).length > 0) return false
  if (reason === "orchestrator_turn_failed") {
    const runs = Object.values(deps.store.getSubagentRuns(chatId))
    if (runs.some((run) => run.status === "running")) return false
  }
  if (deriveChatSchedules(deps.store.getAutoContinueEvents(chatId), chatId).liveScheduleId !== null) {
    return false
  }

  if (await disarmLoopIfOverBudget(deps, chatId, reason, REARM_NOTICE[reason], armed)) return false

  const timeNotice = loopTimeNotice(deps, armed)
  const wakeText = [REARM_NOTICE[reason], ...(timeNotice === null ? [] : [timeNotice]), armed.prompt].join("\n\n")
  await enqueueSystemWake(deps, chatId, wakeText, { clearContext: true })
  addCounter(LOOP_WAKE_RECOVERED, 1, { reason })
  return true
}

type RearmScheduler = (rearm: () => Promise<void>, delayMs: number) => void

const REARM_AFTER_FAILURE_MS = 3_000

const defaultRearmScheduler: RearmScheduler = (rearm, delayMs) => {
  const timer = setTimeout(() => {
    void rearm().catch((err) => log.warn("[kanna] loop wake re-arm failed", { err }))
  }, delayMs)
  if (typeof timer === "object" && timer !== null && "unref" in timer) timer.unref()
}

export async function handleFailedLoopTurn(
  deps: LoopCommandDeps,
  chatId: string,
  schedule: RearmScheduler = defaultRearmScheduler,
): Promise<void> {
  try {
    const armed = deps.isLoopArmed(chatId)
    if (!armed) return

    const failures = armed.consecutiveFailures + 1
    try {
      await deps.emitAutoContinueEvent({
        v: AUTO_CONTINUE_EVENT_VERSION,
        kind: "loop_run_outcome",
        timestamp: deps.now(),
        chatId,
        scheduleId: crypto.randomUUID(),
        ok: false,
        errorCode: "orchestrator_turn_failed",
      })
    } catch (err) {
      log.warn("[kanna] loop_run_outcome emit failed", { chatId, err })
    }

    if (failures >= loopFailureBudget(armed.parallelism)) {
      await disarmFailingLoop(
        deps,
        chatId,
        "orchestrator",
        failures,
        "The loop's own orchestrator turn failed before it could delegate any work.",
      )
      return
    }

    schedule(async () => {
      await rearmLoopWakeIfLost(deps, chatId, "orchestrator_turn_failed")
    }, REARM_AFTER_FAILURE_MS)
  } catch (err) {
    log.warn("[kanna] handleFailedLoopTurn failed", { chatId, err })
  }
}

export type ResumeLoopResult =
  | { resumed: true; workdirAbs: string | null }
  | { resumed: false; reason: "already_armed" | "no_previous_loop" }

export async function resumeLoop(
  deps: LoopCommandDeps,
  chatId: string,
): Promise<ResumeLoopResult> {
  if (deps.isLoopArmed(chatId)) return { resumed: false, reason: "already_armed" }

  const spec = deriveLastLoopSpec(deps.store.getAutoContinueEvents(chatId), chatId)
  if (!spec) return { resumed: false, reason: "no_previous_loop" }

  await deps.emitAutoContinueEvent({
    v: AUTO_CONTINUE_EVENT_VERSION,
    kind: "loop_armed",
    timestamp: deps.now(),
    chatId,
    scheduleId: crypto.randomUUID(),
    subagentId: spec.subagentId,
    prompt: spec.prompt,
    ...(spec.verifyCommand !== null ? { verifyCommand: spec.verifyCommand } : {}),
    ...(spec.workdirAbs !== null ? { workdirAbs: spec.workdirAbs } : {}),
    parallelism: spec.parallelism,
    ...(spec.timeBudgetMinutes !== null ? { timeBudgetMinutes: spec.timeBudgetMinutes } : {}),
  })

  await rearmLoopWakeIfLost(deps, chatId, "user_resume")
  return { resumed: true, workdirAbs: spec.workdirAbs }
}
