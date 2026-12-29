import { log } from "#shared/log.ts"
import { toError } from "#shared/errors.ts"
import { timeBudgetMs } from "#shared/run-time.ts"

export interface CronBudgetPorts {
  getActiveTurnMap(): ReadonlyMap<string, { cronRun?: { runId: string } }>
  cancel(chatId: string): Promise<void>
}

export type CronBudgetTimer = (fire: () => void, delayMs: number) => () => void

const realTimer: CronBudgetTimer = (fire, delayMs) => {
  const handle = setTimeout(fire, delayMs)
  handle.unref()
  return () => clearTimeout(handle)
}

async function cancelRunTurn(ports: CronBudgetPorts, chatId: string, runId: string): Promise<boolean> {
  if (ports.getActiveTurnMap().get(chatId)?.cronRun?.runId !== runId) return false
  await ports.cancel(chatId)
  return true
}

export interface CronBudgetWatch {
  expect(run: { runId: string; chatId: string; budgetMinutes: number }): void
  turnStarted(runId: string): void
  finish(runId: string): { cutForBudget: boolean }
}

export function createCronBudgetWatch(ports: CronBudgetPorts, startTimer: CronBudgetTimer = realTimer): CronBudgetWatch {
  const expected = new Map<string, { chatId: string; budgetMinutes: number }>()
  const stopTimers = new Map<string, () => void>()
  const cut = new Set<string>()
  return {
    expect({ runId, ...run }) {
      expected.set(runId, run)
    },
    turnStarted(runId) {
      const run = expected.get(runId)
      if (!run) return
      expected.delete(runId)
      const { chatId, budgetMinutes } = run
      stopTimers.set(runId, startTimer(() => {
        stopTimers.delete(runId)
        cut.add(runId)
        cancelRunTurn(ports, chatId, runId).then((cancelled) => {
          if (!cancelled) cut.delete(runId)
        }).catch((error) => {
          cut.delete(runId)
          log.warn("[kanna/cron] cancelling an over-budget run failed", { runId, error: toError(error).message })
        })
      }, timeBudgetMs(budgetMinutes)))
    },
    finish(runId) {
      expected.delete(runId)
      stopTimers.get(runId)?.()
      stopTimers.delete(runId)
      return { cutForBudget: cut.delete(runId) }
    },
  }
}
