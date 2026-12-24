import { cpus } from "node:os"

export const PATIENT = Number.POSITIVE_INFINITY
export const HASTY = 20_000

const QUIET_IDLE_SHARE = 0.45
const VALID_IDLE_SHARE = 0.3
const QUIET_PROCESSOR_SHARE = 0.95
const VALID_PROCESSOR_SHARE = 0.9
const SAMPLE_MS = 1_000

interface Spin {
  at: number
  wallMs: number
  cpuMs: number
}

export interface HostReading {
  idleShare: number
  processorShare: number
  gpuDevicePercent: number | null
  contended: boolean
}

export interface HostProbe {
  watch(): () => HostReading
  waitForQuiet(patienceMs: number): Promise<void>
  close(): void
}

function processorTime(): { idle: number; total: number } {
  return cpus().reduce(({ idle, total }, { times }) => ({
    idle: idle + times.idle,
    total: total + times.idle + times.user + times.sys + times.nice + times.irq,
  }), { idle: 0, total: 0 })
}

async function readGpuDevice(): Promise<number | null> {
  if (process.platform !== "darwin") return null
  const text = await new Response(Bun.spawn(["ioreg", "-r", "-d", "1", "-c", "IOAccelerator"], { stdin: "ignore", stderr: "ignore" }).stdout).text()
  const [, percent] = /"Device Utilization %"=(\d+)/.exec(text) ?? []
  return percent === undefined ? null : Number(percent)
}

export function openHostProbe(): HostProbe {
  const spins: Spin[] = []
  const gpu: { at: number; percent: number }[] = []
  const worker = new Worker(new URL("./hostProbe.worker.ts", import.meta.url).href)
  worker.addEventListener("message", ({ data }: MessageEvent<Spin>) => { spins.push(data) })
  const sampling = setInterval(() => {
    void readGpuDevice().then((percent) => { if (percent !== null) gpu.push({ at: Date.now(), percent }) })
  }, SAMPLE_MS)

  function watch(): () => HostReading {
    const from = Date.now()
    const before = processorTime()
    return () => {
      const after = processorTime()
      const idleShare = (after.idle - before.idle) / (after.total - before.total)
      const seen = spins.filter(({ at }) => at >= from)
      const wallMs = seen.reduce((sum, spin) => sum + spin.wallMs, 0)
      const processorShare = wallMs === 0 ? 0 : seen.reduce((sum, spin) => sum + spin.cpuMs, 0) / wallMs
      const busy = gpu.filter(({ at }) => at >= from).map(({ percent }) => percent)
      return {
        idleShare,
        processorShare,
        gpuDevicePercent: busy.length ? busy.reduce((sum, percent) => sum + percent, 0) / busy.length : null,
        contended: idleShare < VALID_IDLE_SHARE || processorShare < VALID_PROCESSOR_SHARE,
      }
    }
  }

  return {
    watch,
    async waitForQuiet(patienceMs) {
      const startedAt = performance.now()
      while (performance.now() - startedAt < patienceMs) {
        spins.length = 0
        const read = watch()
        await Bun.sleep(SAMPLE_MS)
        const { idleShare, processorShare } = read()
        if (idleShare >= QUIET_IDLE_SHARE && processorShare >= QUIET_PROCESSOR_SHARE) return
      }
    },
    close() {
      clearInterval(sampling)
      worker.terminate()
    },
  }
}
