import type { HarnessProblemOrigin, HarnessProblemReport } from "../shared/harness-problem"
import { isInboxHandlerScheduleId } from "../shared/inbound/handler-turn"
import type { CronRunTag } from "../shared/cron/types"
import type { EventStore } from "./event-store"
import { addCounter, HARNESS_PROBLEMS } from "./observability"

export interface HarnessProblemPort {
  store: Pick<EventStore, "recordHarnessProblem">
  emitStateChange: (chatId: string) => void
}

export async function reportHarnessProblem(port: HarnessProblemPort, chatId: string, report: HarnessProblemReport): Promise<void> {
  await port.store.recordHarnessProblem(chatId, report)
  addCounter(HARNESS_PROBLEMS, 1, { kind: report.kind, origin: report.origin })
  port.emitStateChange(chatId)
}

export function chatProblemOrigin(turn: { scheduleId?: string; cronRun?: CronRunTag } | undefined, loopArmed: boolean): HarnessProblemOrigin {
  if (isInboxHandlerScheduleId(turn?.scheduleId)) return "inbox"
  if (turn?.cronRun !== undefined) return "cron"
  return loopArmed ? "loop" : "chat"
}

export function subagentProblemOrigin(loopArmed: boolean): HarnessProblemOrigin {
  return loopArmed ? "loop" : "subagent"
}
