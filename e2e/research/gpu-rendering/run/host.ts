import { cpus, loadavg } from "node:os"

const QUIET_IDLE_SHARE = 0.45
const VALID_IDLE_SHARE = 0.3
const SAMPLE_MS = 1_000
const LOAD_SAMPLE_MS = 15_000

function processorTime(): { idle: number; total: number } {
  return cpus().reduce(({ idle, total }, { times }) => ({
    idle: idle + times.idle,
    total: total + times.idle + times.user + times.sys + times.nice + times.irq,
  }), { idle: 0, total: 0 })
}

export function watchHost(): () => { idleShare: number; contended: boolean } {
  const before = processorTime()
  return () => {
    const after = processorTime()
    const idleShare = (after.idle - before.idle) / (after.total - before.total)
    return { idleShare, contended: idleShare < VALID_IDLE_SHARE }
  }
}

export async function waitForQuietHost(): Promise<void> {
  for (;;) {
    while ((loadavg()[0] ?? 0) >= cpus().length) await Bun.sleep(LOAD_SAMPLE_MS)
    const read = watchHost()
    await Bun.sleep(SAMPLE_MS)
    if (read().idleShare >= QUIET_IDLE_SHARE) return
  }
}
