import type { NumericBound } from "#shared/numeric.ts"
import { VERIFY_TOOL_TIMEOUT_MS } from "#shared/settings/bounds.ts"

export const TIME_BUDGET_MINUTES_BOUND = {
  path: "time budget (minutes)",
  min: 1,
  max: 10_080,
  integer: true,
} as const satisfies NumericBound

const SECOND = 1_000
const MINUTE = 60 * SECOND
const HOUR = 60 * MINUTE

export function formatElapsed(ms: number): string {
  const totalSeconds = Math.floor(Math.max(0, ms) / SECOND)
  if (totalSeconds < 60) return `${String(totalSeconds)}s`
  const minutes = Math.floor(totalSeconds / 60)
  if (minutes < 60) {
    const seconds = totalSeconds % 60
    return seconds === 0 ? `${String(minutes)}m` : `${String(minutes)}m ${String(seconds)}s`
  }
  const hours = Math.floor(minutes / 60)
  const restMinutes = minutes % 60
  return restMinutes === 0 ? `${String(hours)}h` : `${String(hours)}h ${String(restMinutes)}m`
}

function describeApproxDuration(ms: number): string {
  if (ms < 2 * MINUTE) return `${String(Math.max(1, Math.round(ms / SECOND)))} seconds`
  if (ms < 2 * HOUR) return `${String(Math.round(ms / MINUTE))} minutes`
  return `${String(Math.round(ms / HOUR))} hours`
}

export function subagentTimeLimitNotice(stallLimitMs: number): string {
  return `Kanna stops this run if it goes about ${describeApproxDuration(stallLimitMs)} without any output or tool activity,`
    + ` or about ${describeApproxDuration(stallLimitMs + VERIFY_TOOL_TIMEOUT_MS)} while a tool call is still running.`
    + " If you cannot finish the task, return what is done and what remains instead of running on."
}

export function loopTimeBudgetNotice(budgetMinutes: number, elapsedMs: number): string {
  return `Time budget: ${formatElapsed(budgetMinutes * MINUTE)}; ${formatElapsed(elapsedMs)} has passed since the loop was armed.`
    + " Kanna disarms the loop when the budget is spent, so size the next step to fit and leave the task list showing what remains."
}

export function loopTimeBudgetSpentNotice(budgetMinutes: number, elapsedMs: number): string {
  return `its time budget of ${formatElapsed(budgetMinutes * MINUTE)} is spent (${formatElapsed(elapsedMs)} since it was armed)`
}

export function cronTimeBudgetNotice(budgetMinutes: number): string {
  return `This run has a time budget of ${formatElapsed(budgetMinutes * MINUTE)}; Kanna cancels it when the budget is spent.`
    + " Finish within it, or say plainly what remains."
}

export function timeBudgetMs(budgetMinutes: number): number {
  return budgetMinutes * MINUTE
}

export function timeBudgetSpent(budgetMinutes: number, elapsedMs: number): boolean {
  return elapsedMs >= timeBudgetMs(budgetMinutes)
}

export function ranFor(ms: number): string {
  return `ran ${formatElapsed(ms)}`
}
