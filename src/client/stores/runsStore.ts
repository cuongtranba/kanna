import { create } from "zustand"
import type { KannaStatus } from "#shared/types.ts"
import type { RunQuotasSnapshot, RunningRunRow, RunsSnapshot, WaitingRunRow } from "#shared/run-environments/runs-snapshot.ts"

const NOTHING_RUNNING: readonly RunningRunRow[] = []
const NOTHING_WAITING: readonly WaitingRunRow[] = []

interface RunsState {
  running: readonly RunningRunRow[]
  waiting: readonly WaitingRunRow[]
  quotas: RunQuotasSnapshot | null
  setRuns(snapshot: RunsSnapshot): void
  setQuotas(quotas: RunQuotasSnapshot): void
}

export const useRunsStore = create<RunsState>()((set) => ({
  running: NOTHING_RUNNING,
  waiting: NOTHING_WAITING,
  quotas: null,
  setRuns: ({ running, waiting }) => set({ running, waiting }),
  setQuotas: (quotas) => set({ quotas }),
}))

const HANDLED_IN_THE_CHAT: ReadonlySet<WaitingRunRow["reason"]["kind"]> = new Set(["needs_answer", "needs_run"])

function runInLine(waiting: readonly WaitingRunRow[], chatId: string | null): WaitingRunRow | undefined {
  return waiting.find((run) => run.runId === chatId && !HANDLED_IN_THE_CHAT.has(run.reason.kind))
}

export function useRunInLine(chatId: string | null): WaitingRunRow | undefined {
  return useRunsStore((state) => runInLine(state.waiting, chatId))
}

export function useIsInLine(chatId: string, status: KannaStatus): boolean {
  return useRunsStore((state) => {
    const run = runInLine(state.waiting, chatId)
    return run !== undefined && (status === "idle" || run.resuming)
  })
}
