import type { ChatStateTimings, KannaStatus } from "#shared/types.ts"
import { formatCompactDuration, formatLiveDuration } from "#client/lib/formatDuration.ts"
import { statusLabel } from "#client/lib/statusLabel.ts"

const SESSION_TOTAL_MIN_LEAD_MS = 1_000

export function sessionTotalAddsTime(timings: ChatStateTimings): boolean {
  return timings.stateEnteredAt - timings.activeSessionStartedAt >= SESSION_TOTAL_MIN_LEAD_MS
}

export function sessionTimingReadout(status: KannaStatus, timings: ChatStateTimings): string[] {
  const lines = [`${statusLabel(status)} for ${formatLiveDuration(timings.derivedAtMs - timings.stateEnteredAt)}`]
  if (sessionTotalAddsTime(timings)) {
    lines.push(`${formatCompactDuration(timings.derivedAtMs - timings.activeSessionStartedAt)} since this stretch of work began`)
  }
  if (timings.lastTurnDurationMs != null) {
    lines.push(`Last turn took ${formatCompactDuration(timings.lastTurnDurationMs)}`)
  }
  return lines
}
