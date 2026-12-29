import { errorMessage } from "#shared/errors.ts"
import { log } from "#shared/log.ts"
import { HARNESS_TRAITS, type RunHarness } from "#shared/run-environments/provider-traits.ts"
import type { RunEnvironmentPublic } from "#shared/run-environments/settings.ts"
import type { QuotaWindow } from "#shared/run-environments/wait-reason.ts"

export type QuotaReader = () => Promise<readonly QuotaWindow[]>

export const QUOTA_TTL_MS = 5 * 60_000

interface Reading {
  readonly windows: readonly QuotaWindow[]
  readonly checkedAt: number
}

export interface RunQuotasPorts {
  readonly readers: Readonly<Partial<Record<RunHarness, QuotaReader>>>
  readonly localRunsUseOtherAccount: (harness: RunHarness) => boolean
  readonly now?: () => number
}

export class RunQuotas {
  private readonly readings = new Map<RunHarness, Reading>()
  private readonly inFlight = new Set<RunHarness>()
  private readonly listeners = new Set<() => void>()
  private readonly now: () => number

  constructor(private readonly ports: RunQuotasPorts) {
    this.now = ports.now ?? Date.now
  }

  signedInAccount(harness: RunHarness): readonly QuotaWindow[] | null {
    const reading = this.readings.get(harness)
    if (!reading || this.now() - reading.checkedAt >= QUOTA_TTL_MS) void this.refresh(harness)
    return reading === undefined ? null : reading.windows.filter(({ resetsAt }) => resetsAt === null || resetsAt > this.now())
  }

  covering(harness: RunHarness, kind: RunEnvironmentPublic["kind"]): readonly QuotaWindow[] {
    return kind === "local" && this.ports.localRunsUseOtherAccount(harness) ? [] : this.signedInAccount(harness) ?? []
  }

  onChange(listener: () => void): () => void {
    this.listeners.add(listener)
    return () => { this.listeners.delete(listener) }
  }

  private async refresh(harness: RunHarness): Promise<void> {
    const read = this.ports.readers[harness]
    if (!read || this.inFlight.has(harness)) return
    this.inFlight.add(harness)
    let windows = this.readings.get(harness)?.windows ?? []
    try {
      windows = await read()
    } catch (error) {
      log.warn(`[kanna/quota] ${HARNESS_TRAITS[harness].label} did not report its quota`, { error: errorMessage(error) })
    }
    this.readings.set(harness, { windows, checkedAt: this.now() })
    this.inFlight.delete(harness)
    for (const listener of this.listeners) listener()
  }
}
