import type { AgentProvider } from "#shared/core-types.ts"
import type { RunHarness } from "#shared/run-environments/provider-traits.ts"
import type { RunOrigin } from "#shared/run-environments/run-origin.ts"
import type { QuotaWindow, RunWaitReason } from "#shared/run-environments/wait-reason.ts"

export type SlotClass = "shared" | "kept"

interface RunRow {
  readonly runId: string
  readonly chatId: string
  readonly title: string
  readonly provider: AgentProvider
  readonly origin: RunOrigin
  readonly environmentId: string
}

export interface RunningRunRow extends RunRow {
  readonly slot: SlotClass
  readonly startedAt: number | null
  readonly sharesFolderWith: readonly string[]
}

export interface WaitingRunRow extends RunRow {
  readonly resuming: boolean
  readonly reason: RunWaitReason
  readonly startsAt: number | null
}

export interface RunsSnapshot {
  readonly running: readonly RunningRunRow[]
  readonly waiting: readonly WaitingRunRow[]
}

export type RunQuotasSnapshot = Readonly<Partial<Record<RunHarness, readonly QuotaWindow[] | null>>>
