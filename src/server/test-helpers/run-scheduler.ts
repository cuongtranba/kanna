import { defaultRunEnvironment } from "#shared/run-environments/settings.ts"
import { RunScheduler, type RunSchedulerPorts } from "#server/run-scheduler/run-scheduler.ts"

export function testRunScheduler(slots = 50, ports: Partial<RunSchedulerPorts> = {}): RunScheduler {
  const environment = defaultRunEnvironment("local")
  const rule = { allowed: true, slotLimit: slots }
  return new RunScheduler({
    environments: () => [{ ...environment, slots, keptSlots: 0, providers: { claude: rule, codex: rule, antigravity: rule } }],
    quotaOf: () => null,
    liveTurns: () => [],
    nextTurn: () => null,
    onRunsChanged: () => {},
    onStartFailed: () => {},
    now: Date.now,
    after: (delayMs, run) => {
      const timer = setTimeout(run, delayMs)
      return () => clearTimeout(timer)
    },
    ...ports,
  })
}
