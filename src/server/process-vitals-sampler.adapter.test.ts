import { mkdtempSync, rmSync, symlinkSync } from "node:fs"
import { tmpdir } from "node:os"
import path from "node:path"
import { expect, test } from "vite-plus/test"
import { createLeftoverProcessGuard } from "#server/leftover-process-guard.ts"
import { startProcessVitalsSampler } from "#server/process-vitals-sampler.adapter.ts"

const WARM_UP_TICKS = 3
const BLOCK_MS = 150

function nextTick(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms))
}

function blockEventLoop(ms: number): void {
  const until = performance.now() + ms
  while (performance.now() < until) {
    continue
  }
}

test.skipIf(process.platform === "win32")(
  "reports a blocked event loop and the resident memory of a spawned child process",
  async () => {
    const sampler = startProcessVitalsSampler({ intervalMs: 3_600_000 })
    const child = Bun.spawn(["sleep", "30"], { stdin: "ignore", stdout: "ignore", stderr: "ignore" })
    try {
      for (let tick = 0; tick < WARM_UP_TICKS; tick++) await nextTick(30)
      blockEventLoop(BLOCK_MS)
      await nextTick(30)

      const vitals = await sampler.sample()

      expect(vitals.eventLoop?.maxMs ?? 0).toBeGreaterThanOrEqual(100)
      const others = vitals.children?.find((usage) => usage.kind === "other")
      expect(others?.rssBytes ?? 0).toBeGreaterThan(0)
      expect(others?.count ?? 0).toBeGreaterThanOrEqual(1)
      expect(sampler.latest()).toEqual(vitals)
    } finally {
      child.kill()
      sampler.stop()
    }
  },
  30_000,
)

const HELD_BYTES = 64 * 1024 * 1024

const STUBBORN_WORKER = `
const held = Buffer.alloc(${HELD_BYTES}, 1)
process.on("SIGTERM", () => held.fill(2))
setInterval(() => held.fill(3), 1000)
console.log("ready")
`

const AGENT = `
const worker = Bun.spawn([process.execPath, "-e", process.env.WORKER_SOURCE], { stdin: "ignore", stdout: "pipe", stderr: "ignore" })
await worker.stdout.getReader().read()
console.log(worker.pid)
setInterval(() => {}, 1000)
`

function isRunning(pid: number): boolean {
  try {
    process.kill(pid, 0)
    return true
  } catch {
    return false
  }
}

test(
  "a worker that outlives its agent and ignores SIGTERM is measured and killed",
  async () => {
    const binDir = mkdtempSync(path.join(tmpdir(), "kanna-leftover-"))
    const agentBin = path.join(binDir, "claude")
    symlinkSync(process.execPath, agentBin)
    const sampler = startProcessVitalsSampler({
      intervalMs: 3_600_000,
      onSample: ({ leftovers }) => check(leftovers ?? []),
    })
    const check = createLeftoverProcessGuard({
      limitBytes: HELD_BYTES / 2,
      stop: ({ pid }, signal) => process.kill(pid, signal),
    })
    const agent = Bun.spawn([agentBin, "-e", AGENT], {
      stdin: "ignore",
      stdout: "pipe",
      stderr: "ignore",
      env: { ...process.env, WORKER_SOURCE: STUBBORN_WORKER },
    })
    let workerPid = 0
    try {
      const { value } = await agent.stdout.getReader().read()
      workerPid = Number(new TextDecoder().decode(value))
      await sampler.sample()
      agent.kill("SIGKILL")
      await agent.exited

      let largestBytes = 0
      await expect.poll(async () => {
        const { leftovers } = await sampler.sample()
        largestBytes = Math.max(largestBytes, ...(leftovers ?? []).map((leftover) => leftover.memoryBytes))
        return isRunning(workerPid)
      }, { timeout: 20_000, interval: 100 }).toBe(false)
      expect(largestBytes).toBeGreaterThanOrEqual(HELD_BYTES)
    } finally {
      agent.kill("SIGKILL")
      if (workerPid > 0 && isRunning(workerPid)) process.kill(workerPid, "SIGKILL")
      sampler.stop()
      rmSync(binDir, { recursive: true, force: true })
    }
  },
  60_000,
)
