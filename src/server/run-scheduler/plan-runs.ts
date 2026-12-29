import type { AgentProvider } from "#shared/core-types.ts"
import { PROVIDER_RUN_TRAITS, type RunHarness } from "#shared/run-environments/provider-traits.ts"
import { isTypedRun, type RunOrigin } from "#shared/run-environments/run-origin.ts"
import type { SlotClass } from "#shared/run-environments/runs-snapshot.ts"
import type { QuotaWindow, RunWaitReason } from "#shared/run-environments/wait-reason.ts"

export interface EnvironmentCapacity {
  readonly id: string
  readonly kind: "local" | "cloud"
  readonly slots: number
  readonly keptSlots: number
  readonly providers: Readonly<Record<RunHarness, { readonly allowed: boolean; readonly slotLimit: number }>>
}

export interface PlannedRun {
  readonly runId: string
  readonly chatId: string
  readonly environmentId: string
  readonly provider: AgentProvider
  readonly folder: string | null
}

export interface RunningRun extends PlannedRun {
  readonly slot: SlotClass
}

export interface WaitingRun extends PlannedRun {
  readonly origin: RunOrigin
  readonly resuming: boolean
  readonly since: number
}

export interface QuotaReading {
  readonly pauseAtPercent: number
  readonly windows: readonly QuotaWindow[]
}

export type QuotaLookup = (harness: RunHarness, kind: EnvironmentCapacity["kind"]) => QuotaReading | null

export interface RunPlanInput {
  readonly environments: readonly EnvironmentCapacity[]
  readonly running: readonly RunningRun[]
  readonly waiting: readonly WaitingRun[]
  readonly quotaOf: QuotaLookup
  readonly now: number
}

export interface Admission {
  readonly runId: string
  readonly slot: SlotClass
}

export interface StillWaiting {
  readonly runId: string
  readonly reason: RunWaitReason
  readonly startsAt: number | null
}

export interface RunPlan {
  readonly admitted: readonly Admission[]
  readonly waiting: readonly StillWaiting[]
}

const FULL_QUOTA_PERCENT = 100

function linePosition(run: WaitingRun): number {
  if (run.resuming) return 0
  return isTypedRun(run.origin) ? 1 : 2
}

function quotaHold(
  run: WaitingRun,
  environment: EnvironmentCapacity,
  input: RunPlanInput,
): Omit<StillWaiting, "runId"> | null {
  const { harness, drawsHarnessQuota } = PROVIDER_RUN_TRAITS[run.provider]
  const automatic = !isTypedRun(run.origin)
  const canBeHeld = drawsHarnessQuota && !run.resuming && (automatic || environment.kind === "cloud")
  const quota = canBeHeld ? input.quotaOf(harness, environment.kind) : null
  if (!quota) return null
  const threshold = automatic ? quota.pauseAtPercent : FULL_QUOTA_PERCENT
  const over = quota.windows
    .filter((window) => window.usedPercent >= threshold && (window.resetsAt === null || window.resetsAt > input.now))
    .sort((a, b) => (b.resetsAt ?? Infinity) - (a.resetsAt ?? Infinity))
  const last = over[0]
  if (!last) return null
  const reason: RunWaitReason = automatic
    ? { kind: "quota_paused", harness, window: last.id, usedPercent: last.usedPercent }
    : { kind: "quota_reached", harness, window: last.id }
  return { reason, startsAt: last.resetsAt }
}

function takeSlot(
  run: WaitingRun,
  environment: EnvironmentCapacity,
  running: readonly RunningRun[],
): SlotClass | RunWaitReason {
  const { harness } = PROVIDER_RUN_TRAITS[run.provider]
  const here = running.filter((other) => other.environmentId === environment.id)
  const shared = here.filter((other) => other.slot === "shared")
  const keptSlots = Math.min(environment.keptSlots, environment.slots - 1)
  const sharedSlots = environment.slots - keptSlots
  const anyFree = here.length < environment.slots
  const limit = environment.providers[harness].slotLimit
  const underLimit = shared.filter((other) => PROVIDER_RUN_TRAITS[other.provider].harness === harness).length < limit

  if (anyFree && shared.length < sharedSlots && underLimit) return "shared"
  if (anyFree && isTypedRun(run.origin) && here.length - shared.length < keptSlots) return "kept"
  return anyFree && shared.length < sharedSlots
    ? { kind: "provider_limit", harness, limit }
    : { kind: "slots_full", sharedSlots }
}

export function planRuns(input: RunPlanInput): RunPlan {
  const running = [...input.running]
  const admitted: Admission[] = []
  const waiting: StillWaiting[] = []
  const line = [...input.waiting].sort((a, b) => linePosition(a) - linePosition(b) || a.since - b.since)

  for (const run of line) {
    const hold = (reason: RunWaitReason, startsAt: number | null = null): void => {
      waiting.push({ runId: run.runId, reason, startsAt })
    }
    const { harness, runsInCloud } = PROVIDER_RUN_TRAITS[run.provider]
    const environment = input.environments.find((candidate) => candidate.id === run.environmentId)
    const runnable = environment !== undefined && (environment.kind === "local" || runsInCloud)
    if (!runnable || (!environment.providers[harness].allowed && !run.resuming)) {
      hold({ kind: "provider_not_allowed", harness })
      continue
    }
    const quota = quotaHold(run, environment, input)
    if (quota) {
      hold(quota.reason, quota.startsAt)
      continue
    }
    const folderHolder = run.folder === null ? undefined : running.find((other) => other.folder === run.folder)
    if (folderHolder) {
      hold({ kind: "folder_busy", heldByChatId: folderHolder.chatId })
      continue
    }
    const slot = takeSlot(run, environment, running)
    if (typeof slot !== "string") {
      hold(slot)
      continue
    }
    admitted.push({ runId: run.runId, slot })
    running.push({ ...run, slot })
  }
  return { admitted, waiting }
}
