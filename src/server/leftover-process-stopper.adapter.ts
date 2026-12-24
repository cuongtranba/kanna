import os from "node:os"
import { isErrnoException, toError } from "#shared/errors.ts"
import { log } from "#shared/log.ts"
import { readIntEnv } from "#server/env-int.ts"
import { createLeftoverProcessGuard, defaultLeftoverLimitBytes, type StopSignal } from "#server/leftover-process-guard.ts"
import type { LeftoverProcess, ProcessVitals } from "#server/process-vitals.ts"

const BYTES_PER_MB = 1024 * 1024

function stopLeftover({ pid, command, memoryBytes }: LeftoverProcess, signal: StopSignal): void {
  const memoryMb = Math.round(memoryBytes / BYTES_PER_MB)
  try {
    process.kill(pid, signal)
    log.warn("[kanna/leftovers] stopping a process an agent left behind", { pid, command, memoryMb, signal })
  } catch (error) {
    if (isErrnoException(error) && error.code === "ESRCH") return
    log.warn("[kanna/leftovers] could not stop a process an agent left behind", { pid, command, memoryMb, signal, error: toError(error).message })
  }
}

export function startLeftoverProcessGuard(): (vitals: ProcessVitals) => void {
  const defaultLimitMb = Math.round(defaultLeftoverLimitBytes(os.totalmem()) / BYTES_PER_MB)
  const limitMb = readIntEnv(process.env.KANNA_LEFTOVER_MEMORY_LIMIT_MB, defaultLimitMb, { min: 0 })
  const check = createLeftoverProcessGuard({ limitBytes: limitMb * BYTES_PER_MB, stop: stopLeftover })
  return ({ leftovers }) => check(leftovers ?? [])
}
