import { existsSync } from "node:fs"
import { join, normalize } from "node:path"
import { chromium, firefox, webkit, type CDPSession, type Page } from "@playwright/test"
import type { TraceSummary } from "#e2e/research/gpu-rendering/core/trace.ts"
import type { Recording } from "#e2e/research/gpu-rendering/lab/recorder.ts"
import { openHostProbe, type HostReading } from "#e2e/research/gpu-rendering/run/host.ts"
import { traceWhile, usedHeapMb } from "#e2e/research/gpu-rendering/run/tracing.ts"

export type EngineName = "chromium" | "firefox" | "webkit"
export type Checks = Record<string, number | string | boolean | null>

export interface LabOptions {
  engine: EngineName
  headed: boolean
  viewport: { width: number; height: number }
  dpr: number
  windowPosition?: string
  patienceMs: number
}

export interface Trial {
  query: Record<string, string | number>
  cpuSlowdown?: number
  warm?: (page: Page) => Promise<void>
  act: (page: Page) => Promise<Recording | void>
  check?: (page: Page) => Promise<Checks>
  keepTrace?: string
  recordsItself?: boolean
}

export interface TrialResult extends HostReading {
  recording: Recording
  trace: TraceSummary | null
  heapMb: number | null
  errors: string[]
  checks: Checks
}

export interface Lab {
  version: string
  gpu: string
  page: Page
  open(query: Trial["query"]): Promise<void>
  run(trial: Trial): Promise<TrialResult>
  close(): Promise<void>
}

const REPO = join(import.meta.dirname, "..", "..", "..", "..")
const DIST = join(REPO, "e2e", ".output", "gpu-lab")
const ENGINES = { chromium, firefox, webkit }
const ISOLATION_HEADERS = { "Cross-Origin-Opener-Policy": "same-origin", "Cross-Origin-Embedder-Policy": "require-corp" }
const CHROME_ARGS = [
  "--enable-gpu-rasterization",
  "--enable-unsafe-webgpu",
  "--enable-precise-memory-info",
  "--disable-background-timer-throttling",
  "--disable-renderer-backgrounding",
  "--disable-backgrounding-occluded-windows",
]

function serveLab() {
  if (!existsSync(join(DIST, "index.html"))) throw new Error("build the lab first: bunx vp build -c e2e/research/gpu-rendering/lab/vite.config.ts")
  return Bun.serve({
    port: 0,
    hostname: "127.0.0.1",
    async fetch(request) {
      const path = normalize(decodeURIComponent(new URL(request.url).pathname))
      const file = Bun.file(join(DIST, path === "/" ? "index.html" : path))
      return (await file.exists()) ? new Response(file, { headers: ISOLATION_HEADERS }) : new Response(null, { status: 404 })
    },
  })
}

function readGpu(page: Page): Promise<string> {
  return page.evaluate(() => {
    const gl = document.createElement("canvas").getContext("webgl2")
    const info = gl?.getExtension("WEBGL_debug_renderer_info")
    return gl ? String(gl.getParameter(info ? info.UNMASKED_RENDERER_WEBGL : gl.RENDERER)) : "no WebGL2"
  })
}

const ATTEMPTS = 2

export async function resumeRows(path: string, header: object, isFilling: boolean): Promise<(repeat: number, condition: object) => boolean> {
  if (!existsSync(path)) await Bun.write(path, `${JSON.stringify(header)}\n`)
  const text = await Bun.file(path).text()
  const rows: { repeat: number; condition: object; contended?: boolean; failed?: string }[] = text.trim().split("\n").slice(1).map((line) => JSON.parse(line))
  const same = JSON.stringify
  return (repeat, condition) => {
    const tried = rows.filter((row) => !row.failed && row.repeat === repeat && same(row.condition) === same(condition))
    return tried.some((row) => !row.contended) || (!isFilling && tried.length >= ATTEMPTS)
  }
}

export async function runUncontended(lab: Lab, trial: Trial, save: (result: TrialResult) => void): Promise<void> {
  for (let attempt = 0; attempt < ATTEMPTS; attempt += 1) {
    const result = await lab.run(trial)
    save(result)
    if (!result.contended) return
  }
}

export async function openLab({ engine, headed, viewport, dpr, windowPosition, patienceMs }: LabOptions): Promise<Lab> {
  const server = serveLab()
  const host = openHostProbe()
  const isChromium = engine === "chromium"
  const browser = await ENGINES[engine].launch({
    headless: !headed,
    ...(isChromium ? { channel: "chrome", args: [...CHROME_ARGS, ...(windowPosition ? [`--window-position=${windowPosition}`] : [])] } : {}),
  })
  const context = await browser.newContext({ viewport, deviceScaleFactor: dpr, colorScheme: "light", locale: "en-US" })
  const page = await context.newPage()
  const cdp: CDPSession | null = isChromium ? await context.newCDPSession(page) : null
  const gpu = await readGpu(page)
  let errors: string[] = []
  page.on("pageerror", (error) => errors.push(String(error)))

  async function open(query: Trial["query"]): Promise<void> {
    const search = new URLSearchParams(Object.entries(query).map(([key, value]) => [key, String(value)]))
    await page.goto(`${server.url.href}?${search.toString()}`)
    await page.waitForSelector("html[data-lab-ready]", { state: "attached", timeout: 120_000 })
  }

  return {
    version: browser.version(),
    gpu,
    page,
    open,
    async run({ query, cpuSlowdown = 1, warm, act, check, keepTrace, recordsItself = false }) {
      errors = []
      await cdp?.send("Emulation.setCPUThrottlingRate", { rate: 1 })
      await open(query)
      await host.waitForQuiet(patienceMs)
      await cdp?.send("Emulation.setCPUThrottlingRate", { rate: cpuSlowdown })
      await warm?.(page)
      const taken: { recording?: Recording; reading?: HostReading } = {}
      const measured = async () => {
        if (!recordsItself) await page.evaluate(() => window.kannaLab.recorder.begin())
        const readHost = host.watch()
        const own = await act(page)
        taken.recording = own ?? await page.evaluate(() => window.kannaLab.recorder.end())
        taken.reading = readHost()
      }
      const traced = isChromium ? await traceWhile(browser, measured, keepTrace) : await measured().then(() => null)
      const { recording, reading } = taken
      if (!recording || !reading) throw new Error("the trial recorded nothing")
      const checks = (await check?.(page)) ?? {}
      return { recording, trace: traced?.summary ?? null, heapMb: isChromium ? await usedHeapMb(page) : null, ...reading, errors, checks }
    },
    async close() {
      host.close()
      await browser.close()
      await server.stop(true)
    },
  }
}

declare global {
  interface Window {
    kannaLab: import("#e2e/research/gpu-rendering/lab/chat/mountChatLab.tsx").ChatLabHandle & import("#e2e/research/gpu-rendering/lab/log/mountLogLab.ts").LogLab & import("#e2e/research/gpu-rendering/lab/worker/mountWorkerLab.ts").WorkerLabHandle
  }
}