import { dlopen, FFIType } from "bun:ffi"
import { readFileSync } from "node:fs"

const RUSAGE_INFO_V0 = 0
const RUSAGE_INFO_V0_WORDS = 12
const PHYS_FOOTPRINT_WORD = 9

export type FootprintReader = (pid: number) => number | null

function openDarwinReader(): FootprintReader {
  const { symbols } = dlopen("/usr/lib/libproc.dylib", {
    proc_pid_rusage: { args: [FFIType.i32, FFIType.i32, FFIType.ptr], returns: FFIType.i32 },
  })
  const usage = new BigUint64Array(RUSAGE_INFO_V0_WORDS)
  return (pid) => symbols.proc_pid_rusage(pid, RUSAGE_INFO_V0, usage) === 0 ? Number(usage[PHYS_FOOTPRINT_WORD]) : null
}

function readLinuxFootprint(pid: number): number | null {
  try {
    const fields = [...readFileSync(`/proc/${pid}/status`, "utf8").matchAll(/^Vm(?:RSS|Swap):\s+(\d+) kB$/gm)]
    return fields.reduce((sum, field) => sum + Number(field[1]) * 1024, 0)
  } catch {
    return null
  }
}

export function openFootprintReader(): FootprintReader {
  if (process.platform === "linux") return readLinuxFootprint
  if (process.platform !== "darwin") return () => null
  try {
    return openDarwinReader()
  } catch {
    return () => null
  }
}
