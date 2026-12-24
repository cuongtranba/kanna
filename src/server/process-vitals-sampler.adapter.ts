import { execFile } from "node:child_process"
import { monitorEventLoopDelay } from "node:perf_hooks"
import { promisify } from "node:util"
import { openFootprintReader, type FootprintReader } from "#server/process-footprint.adapter.ts"
import {
  createChildProcessTracker,
  eventLoopDelayFromNanos,
  PS_COLUMNS,
  type ChildProcessReading,
  type ChildProcessTracker,
  type EventLoopDelay,
  type ProcessVitals,
} from "#server/process-vitals.ts"

const execFileAsync = promisify(execFile)

const PS_ARGS = ["-A", "-o", PS_COLUMNS]
const PS_TIMEOUT_MS = 2_000
const PS_MAX_BUFFER_BYTES = 4 * 1024 * 1024
const EVENT_LOOP_RESOLUTION_MS = 20

export interface ProcessVitalsSamplerOptions {
  intervalMs: number
  onSample?: (vitals: ProcessVitals) => void
}

export interface ProcessVitalsSampler {
  latest(): ProcessVitals
  sample(): Promise<ProcessVitals>
  stop(): void
}

async function readChildProcesses(tracker: ChildProcessTracker, footprintOf: FootprintReader): Promise<ChildProcessReading | null> {
  try {
    const pending = execFileAsync("ps", PS_ARGS, {
      timeout: PS_TIMEOUT_MS,
      maxBuffer: PS_MAX_BUFFER_BYTES,
      env: { ...process.env, LC_ALL: "C" },
    })
    const samplerPids = new Set<number>(pending.child.pid === undefined ? [] : [pending.child.pid])
    const { stdout } = await pending
    const { children, leftovers } = tracker.read(stdout, samplerPids)
    return {
      children,
      leftovers: leftovers.map((leftover) => ({ ...leftover, memoryBytes: footprintOf(leftover.pid) ?? leftover.memoryBytes })),
    }
  } catch {
    return null
  }
}

export function startProcessVitalsSampler(options: ProcessVitalsSamplerOptions): ProcessVitalsSampler {
  const histogram = monitorEventLoopDelay({ resolution: EVENT_LOOP_RESOLUTION_MS })
  histogram.enable()
  const tracker = createChildProcessTracker(process.pid)
  const footprintOf = openFootprintReader()
  let cached: ProcessVitals = { eventLoop: null, children: null, leftovers: null }
  let inFlight: Promise<ProcessVitals> | null = null

  const readEventLoop = (): EventLoopDelay | null => {
    const delay = histogram.count > 0
      ? eventLoopDelayFromNanos(histogram.percentile(50), histogram.percentile(99), histogram.max)
      : null
    histogram.reset()
    return delay
  }

  const sample = (): Promise<ProcessVitals> => {
    if (inFlight) return inFlight
    const eventLoop = readEventLoop()
    inFlight = readChildProcesses(tracker, footprintOf)
      .then((reading) => {
        cached = { eventLoop, children: reading?.children ?? null, leftovers: reading?.leftovers ?? null }
        options.onSample?.(cached)
        return cached
      })
      .finally(() => {
        inFlight = null
      })
    return inFlight
  }

  const timer = setInterval(() => {
    if (inFlight) return
    void sample()
  }, options.intervalMs)
  timer.unref()

  return {
    latest: () => cached,
    sample,
    stop() {
      clearInterval(timer)
      histogram.disable()
    },
  }
}
