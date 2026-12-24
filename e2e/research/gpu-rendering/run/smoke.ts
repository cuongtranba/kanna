import { openLab } from "#e2e/research/gpu-rendering/run/lab.ts"

const lab = await openLab({ engine: "chromium", headed: true, viewport: { width: 1440, height: 900 }, dpr: 2, windowPosition: "2600,100" })
console.log(lab.version, "|", lab.gpu)
for (const [kind, variant] of [["mixed", "baseline"], ["code", "baseline"], ["code", "worker-set"]] as const) {
  const result = await lab.run({
    query: { surface: "chat", messages: 200, variant },
    warm: async (page) => {
      await page.evaluate((stream) => window.kannaLab.stream(stream), { kind, tokensPerSecond: 100 })
      await page.waitForTimeout(3_000)
    },
    act: async (page) => { await page.waitForTimeout(6_000) },
    check: async (page) => await page.evaluate(() => ({ ...window.kannaLab.scrollState(), rows: document.querySelectorAll("[data-transcript-row-id]").length })),
  })
  console.log(kind, variant, JSON.stringify({ ...result.trace, frameCpu: result.trace?.frameCpu.length, frames: result.recording.frameIntervals.length, commits: result.recording.commits, longFrames: result.recording.longFrames.length, heapMb: result.heapMb, load: result.loadAverage, checks: result.checks, errors: result.errors.slice(0, 3) }))
}
const { page } = lab
await lab.open({ surface: "chat", messages: 200 })
await page.evaluate(() => window.kannaLab.stream({ kind: "code", tokensPerSecond: 100 }))
await page.waitForTimeout(4_000)
await page.screenshot({ path: "/tmp/gpu-lab-chat.png" })
await lab.close()
