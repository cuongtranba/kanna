import { create } from "zustand"
import type { CronJobsGlobalRow } from "../../shared/cron/types"

const EMPTY: readonly CronJobsGlobalRow[] = []

interface CronJobsState {
  rows: readonly CronJobsGlobalRow[]
  confirmed: boolean
  setRows(rows: readonly CronJobsGlobalRow[]): void
  markUnconfirmed(): void
}

export const useCronJobsStore = create<CronJobsState>()((set) => ({
  rows: EMPTY,
  confirmed: false,
  setRows: (rows) => set({ rows: rows.length > 0 ? rows : EMPTY, confirmed: true }),
  markUnconfirmed: () => set({ confirmed: false }),
}))
