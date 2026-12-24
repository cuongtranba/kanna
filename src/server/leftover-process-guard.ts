import { leftoverMemoryBytes, type LeftoverProcess } from "#server/process-vitals.ts"

const DEFAULT_HOST_MEMORY_SHARE = 0.25

export type StopSignal = "SIGTERM" | "SIGKILL"

export interface LeftoverProcessGuardOptions {
  limitBytes: number
  stop: (leftover: LeftoverProcess, signal: StopSignal) => void
}

export function defaultLeftoverLimitBytes(hostMemoryBytes: number): number {
  return hostMemoryBytes * DEFAULT_HOST_MEMORY_SHARE
}

export function createLeftoverProcessGuard({ limitBytes, stop }: LeftoverProcessGuardOptions): (leftovers: readonly LeftoverProcess[]) => void {
  let asked: ReadonlySet<string> = new Set()

  return (leftovers) => {
    if (limitBytes <= 0) return
    const askedNow = new Set<string>()
    let remainingBytes = leftoverMemoryBytes(leftovers)
    for (const leftover of [...leftovers].sort((a, b) => b.memoryBytes - a.memoryBytes)) {
      if (remainingBytes <= limitBytes) break
      remainingBytes -= leftover.memoryBytes
      const identity = `${leftover.pid}@${leftover.startedAtMs}`
      askedNow.add(identity)
      stop(leftover, asked.has(identity) ? "SIGKILL" : "SIGTERM")
    }
    asked = askedNow
  }
}
