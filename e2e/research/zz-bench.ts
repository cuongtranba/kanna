import { mkdir, writeFile } from "node:fs/promises"
import { join } from "node:path"
import { chromium, type CDPSession, type Page } from "@playwright/test"
import { bootKanna } from "../boot"
import { seedWorkspace } from "../workspace-fixture"
import { wsCommand } from "../ws-command"
import { seedVariableSession } from "./seed"

const args = process.argv.slice(2)
function arg(name: string, fallback: string): string {
  const hit = args.find((value) => value.startsWith(`--${name}=`))
  return hit ? hit.slice(name.length + 3) : fallback
}

const ROWS = Number(arg("rows", "1000"))
const REPEATS = Number(arg("repeats", "3"))
const VARIANT = arg("variant", "unknown")
const OUT = arg("out", "/tmp/r14zl/bench")
const LOAD_CAP_MS = Number(arg("load-cap-ms", "420000"))
const SESSION = "5e5510aa-0000-4000-8000-00000000d001"
const VIEWPORT = { width: 1440, height: 900 }

const COLLECTOR = `
window.__bench = (() => {
  let rec = null
  const loop = (t) => {
    if (rec) {
      if (rec.last) rec.frames.push(t - rec.last)
      rec.last = t
    }
    requestAnimationFrame(loop)
  }
  requestAnimationFrame(loop)
  new PerformanceObserver((list) => { if (rec) for (const entry of list.getEntries()) rec.longTasks.push(entry.duration) }).observe({ type: "longtask" })
  return {
    begin() { rec = { frames: [], longTasks: [], last: 0, start: performance.now() } },
    end() { const result = rec; rec = null; result.duration = performance.now() - result.start; return result },
  }
})()
`

interface Recording { frames: number[], longTasks: number[], duration: number }

function percentile(values: number[], p: number): number | null {
  if (values.length === 0) return null
  const sorted = [...values].sort((a, b) => a - b)
  return Math.round(sorted[Math.min(sorted.length - 1, Math.ceil((p / 100) * sorted.length) - 1)] * 100) / 100
}

function summarise(rec: Recording) {
  return {
    durationMs: Math.round(rec.duration),
    frames: rec.frames.length,
    frameP50: percentile(rec.frames, 50),
    frameP95: percentile(rec.frames, 95),
    frameP99: percentile(rec.frames, 99),
    frameMax: rec.frames.length ? Math.round(Math.max(...rec.frames) * 100) / 100 : null,
    droppedFrames: rec.frames.reduce((sum, delta) => sum + Math.max(0, Math.round(delta / (1000 / 60)) - 1), 0),
    longTasks: rec.longTasks.length,
    longTaskMs: Math.round(rec.longTasks.reduce((a, b) => a + b, 0)),
  }
}

async function metrics(cdp: CDPSession) {
  const { metrics: list } = await cdp.send("Performance.getMetrics")
  return Object.fromEntries(list.map((entry) => [entry.name, entry.value]))
}

function delta(after: Record<string, number>, before: Record<string, number>, name: string): number {
  return Math.round(((after[name] ?? 0) - (before[name] ?? 0)) * 1000)
}

async function oldestQuestion(page: Page): Promise<number> {
  return await page.evaluate(() => Math.min(...[...document.querySelectorAll("[data-transcript-row-id]")].map((row) => Number(/Question (\d+) about/.exec(row.textContent ?? "")?.[1] ?? Infinity))))
}

async function waitFor(check: () => Promise<boolean>, capMs: number): Promise<boolean> {
  const until = Date.now() + capMs
  while (Date.now() < until) {
    if (await check()) return true
    await new Promise((resolve) => setImmediate(resolve))
  }
  return false
}

async function main() {
  const turns = ROWS / 2
  const boot = await bootKanna({ agent: "fixture", seed: async (home) => {
    await seedWorkspace(home, 0)
    await seedVariableSession(home, SESSION, turns, "Question 1 about the bench rail")
  } })
  const browser = await chromium.launch({ channel: "chrome", headless: true })
  const runs: object[] = []
  try {
    const setup = await browser.newPage()
    await setup.goto(boot.baseUrl)
    await setup.waitForSelector("[data-sidebar]", { state: "attached" })
    const imported = JSON.parse(await wsCommand(setup, "import", { type: "sessions.importClaudeSession", sessionIds: [SESSION] }))
    const chatId = imported.result?.results?.[0]?.chatId
    if (typeof chatId !== "string") throw new Error(`import failed: ${JSON.stringify(imported).slice(0, 400)}`)
    await setup.close()
    for (let run = 0; run <= REPEATS; run += 1) {
      const context = await browser.newContext({ viewport: VIEWPORT, deviceScaleFactor: 1 })
      await context.addInitScript(COLLECTOR)
      const page = await context.newPage()
      const errors: string[] = []
      page.on("pageerror", (error) => errors.push(String(error).slice(0, 300)))
      const cdp = await context.newCDPSession(page)
      await cdp.send("Performance.enable")
      const openStart = Date.now()
      await page.goto(`${boot.baseUrl}/chat/${chatId}`)
      await page.getByText(new RegExp(`^Answer ${turns}:`)).waitFor({ state: "visible", timeout: 120_000 })
      const openMs = Date.now() - openStart
      const loadBefore = await metrics(cdp)
      await page.evaluate(() => window.__bench.begin())
      const prependMs: number[] = []
      const loadStart = Date.now()
      let oldest = await oldestQuestion(page)
      let capped = false
      while (oldest > 1) {
        if (Date.now() - loadStart > LOAD_CAP_MS) { capped = true; break }
        const t0 = Date.now()
        const previous = oldest
        const landed = await waitFor(async () => {
          await page.evaluate(() => {
            const el = document.querySelector("[data-transcript-scroller]")
            if (el instanceof HTMLElement) el.scrollTop = 0
          })
          oldest = await oldestQuestion(page)
          return oldest < previous
        }, 60_000)
        if (!landed) { capped = true; break }
        await page.evaluate(() => new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve))))
        prependMs.push(Date.now() - t0)
      }
      const loadRec: Recording = await page.evaluate(() => window.__bench.end())
      const loadAfter = await metrics(cdp)
      const sweepBefore = await metrics(cdp)
      const sweepRec: Recording = await page.evaluate(async () => {
        const el = document.querySelector("[data-transcript-scroller]")
        if (!(el instanceof HTMLElement)) throw new Error("no scroller")
        el.scrollTop = 0
        await new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve)))
        window.__bench.begin()
        for (let index = 0; index < 300; index += 1) {
          el.scrollTop += 240
          await new Promise((resolve) => requestAnimationFrame(resolve))
        }
        return window.__bench.end()
      })
      const sweepAfter = await metrics(cdp)
      await cdp.send("HeapProfiler.enable")
      await cdp.send("HeapProfiler.collectGarbage")
      const finalMetrics = await metrics(cdp)
      const dom = await page.evaluate(() => ({ nodes: document.getElementsByTagName("*").length, rows: document.querySelectorAll("[data-transcript-row-id]").length }))
      runs.push({
        run,
        warmup: run === 0,
        openMs,
        oldestReached: oldest,
        loadCapped: capped,
        pages: prependMs.length,
        prependP50: percentile(prependMs, 50),
        prependP95: percentile(prependMs, 95),
        prependP99: percentile(prependMs, 99),
        prependMax: prependMs.length ? Math.max(...prependMs) : null,
        load: { ...summarise(loadRec), scriptMs: delta(loadAfter, loadBefore, "ScriptDuration"), layoutMs: delta(loadAfter, loadBefore, "LayoutDuration"), taskMs: delta(loadAfter, loadBefore, "TaskDuration") },
        sweep: { ...summarise(sweepRec), scriptMs: delta(sweepAfter, sweepBefore, "ScriptDuration"), layoutMs: delta(sweepAfter, sweepBefore, "LayoutDuration"), taskMs: delta(sweepAfter, sweepBefore, "TaskDuration") },
        heapUsedMb: Math.round(((finalMetrics.JSHeapUsedSize ?? 0) / 1_048_576) * 10) / 10,
        cdpNodes: finalMetrics.Nodes ?? null,
        domElements: dom.nodes,
        renderedRows: dom.rows,
        errors,
      })
      await context.close()
    }
  } finally {
    await browser.close()
    await boot.stop()
  }
  const report = { variant: VARIANT, rows: ROWS, turns: ROWS / 2, repeats: REPEATS, viewport: VIEWPORT, deviceScaleFactor: 1, headless: true, chrome: "channel chrome", runs }
  await mkdir(OUT, { recursive: true })
  await writeFile(join(OUT, `bench-${VARIANT}-${ROWS}.json`), JSON.stringify(report, null, 1))
  console.log(JSON.stringify(report))
}

declare global {
  interface Window {
    __bench: { begin: () => void, end: () => Recording }
  }
}

await main()
