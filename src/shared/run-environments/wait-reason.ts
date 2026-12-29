import type { RunHarness } from "#shared/run-environments/provider-traits.ts"

export const QUOTA_WINDOWS = ["fiveHour", "weekly"] as const
export type QuotaWindowId = (typeof QUOTA_WINDOWS)[number]

export interface QuotaWindow {
  readonly id: QuotaWindowId
  readonly usedPercent: number
  readonly resetsAt: number | null
}

export type BlockedReason =
  | { kind: "needs_answer" }
  | { kind: "needs_run" }

export type RunWaitReason =
  | { kind: "slots_full"; sharedSlots: number }
  | { kind: "provider_limit"; harness: RunHarness; limit: number }
  | { kind: "provider_not_allowed"; harness: RunHarness }
  | { kind: "folder_busy"; heldByChatId: string }
  | { kind: "quota_paused"; harness: RunHarness; window: QuotaWindowId; usedPercent: number }
  | { kind: "quota_reached"; harness: RunHarness; window: QuotaWindowId }
  | BlockedReason
