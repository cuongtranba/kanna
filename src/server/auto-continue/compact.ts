import { compactCronRunEvents } from "#server/cron/compact.ts"
import { compactLoopWakeEvents } from "#server/auto-continue/compact-loop-wakes.ts"
import type { ChatAutomationEvent } from "#server/auto-continue/events.ts"

export function compactAutoContinueEvents(events: ChatAutomationEvent[]): ChatAutomationEvent[] {
  return compactLoopWakeEvents(compactCronRunEvents(events))
}
