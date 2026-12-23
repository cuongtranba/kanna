import type { HarnessProblemOrigin, HarnessProblemReport } from "#shared/harness-problem.ts"
import { isInboxHandlerScheduleId } from "#shared/inbound/handler-turn.ts"
import type { CronRunTag } from "#shared/cron/types.ts"
import type { EventStore } from "#server/event-store.ts"
import { addCounter, HARNESS_PROBLEMS } from "#server/observability.ts"

export interface HarnessProblemPort {
  store: Pick<EventStore, "recordHarnessProblem">
  emitStateChange: (chatId: string) => void
}

export async function reportHarnessProblem(port: HarnessProblemPort, chatId: string, report: HarnessProblemReport): Promise<void> {
  await port.store.recordHarnessProblem(chatId, report)
  addCounter(HARNESS_PROBLEMS, 1, { kind: report.kind, origin: report.origin })
  port.emitStateChange(chatId)
}

export function chatProblemContext(
  turn: { scheduleId?: string; cronRun?: CronRunTag } | undefined,
  loopArmed: boolean,
): Pick<HarnessProblemReport, "origin" | "cronRun"> {
  if (isInboxHandlerScheduleId(turn?.scheduleId)) return { origin: "inbox" }
  if (turn?.cronRun !== undefined) return { origin: "cron", cronRun: turn.cronRun }
  return { origin: loopArmed ? "loop" : "chat" }
}

export function subagentProblemOrigin(loopArmed: boolean): HarnessProblemOrigin {
  return loopArmed ? "loop" : "subagent"
}
