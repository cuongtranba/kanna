import { parseAnsi, toAnsi } from "#e2e/research/gpu-rendering/core/ansi.ts"
import { logLines } from "#e2e/research/gpu-rendering/core/workload.ts"
import { createLogSurface, type Backend } from "#e2e/research/gpu-rendering/lab/log/surface.ts"
import { createXtermSurface, type XtermBackend, type XtermSurface } from "#e2e/research/gpu-rendering/lab/log/xterm.ts"
import type { Recorder, Recording } from "#e2e/research/gpu-rendering/lab/recorder.ts"

export type LogLabBackend = Backend | XtermBackend
export type Scenario = "append" | "scroll" | "resize" | "idle"

export interface RunOptions {
  durationMs: number
  linesPerSecond?: number
  pxPerFrame?: number
}

export interface LogLab {
  recorder: Recorder
  backend(): LogLabBackend
  run(scenario: Scenario, options: RunOptions): Promise<Recording>
  lose(): void
  bytes(): number
  lines(): number
  dispose(): void
}

type Step = (elapsedMs: number, frame: number) => void
type DrivenSurface = Omit<XtermSurface, "backend" | "append"> & { readonly backend: LogLabBackend }

const BACKENDS: readonly LogLabBackend[] = ["dom", "canvas2d", "offscreen", "webgl", "webgpu", "xterm-dom", "xterm-webgl"]
const SCROLLBACK = 100_000
const NARROWEST_PERCENT = 60

async function createSurface(root: HTMLElement, backend: LogLabBackend, mirror: string | null): Promise<DrivenSurface> {
  if (backend === "xterm-dom" || backend === "xterm-webgl") {
    return createXtermSurface(root, { backend, scrollback: SCROLLBACK, screenReaderMode: mirror === "on" })
  }
  const surface = await createLogSurface(root, { backend, scrollback: SCROLLBACK, mirror: mirror !== "off" })
  return Object.assign(surface, { write: (ansi: string) => surface.append(parseAnsi(ansi)) })
}

function bounce(distance: number, span: number): number {
  if (span <= 0) return 0
  const phase = distance % (2 * span)
  return phase <= span ? phase : 2 * span - phase
}

function animate(durationMs: number, step: Step): Promise<void> {
  return new Promise((resolve) => {
    const startedAt = performance.now()
    let frame = 0
    const onFrame = (now: number) => {
      const elapsed = Math.min(durationMs, Math.max(0, now - startedAt))
      step(elapsed, (frame += 1))
      if (elapsed < durationMs) requestAnimationFrame(onFrame)
      else resolve()
    }
    requestAnimationFrame(onFrame)
  })
}

export async function mount(root: HTMLElement, params: URLSearchParams, recorder: Recorder): Promise<LogLab> {
  const wanted = params.get("backend") ?? "dom"
  const backend = BACKENDS.find((candidate) => candidate === wanted)
  if (!backend) throw new Error(`no log back end ${wanted}`)
  const seed = Number(params.get("seed") ?? 1)
  let lineCount = Number(params.get("lines") ?? SCROLLBACK)
  root.style.cssText = "position:fixed;inset:0"
  const surface = await createSurface(root, backend, params.get("mirror"))
  surface.write(toAnsi(logLines(lineCount, seed)))
  await surface.settled()

  const scenarios: Record<Scenario, (options: RunOptions) => Step> = {
    append({ durationMs, linesPerSecond = 500 }) {
      const feed = logLines(Math.floor((durationMs * linesPerSecond) / 1_000), seed, lineCount).map((line) => toAnsi([line]))
      let sent = 0
      return (elapsedMs) => {
        const due = Math.floor((elapsedMs * linesPerSecond) / 1_000)
        if (due === sent) return
        surface.write(feed.slice(sent, due).join("\n"))
        lineCount += due - sent
        sent = due
      }
    },
    scroll({ pxPerFrame = 48 }) {
      const span = surface.contentHeight - root.clientHeight
      const from = Math.floor(span / 2)
      return (_, frame) => surface.scrollTo(bounce(from + frame * pxPerFrame, span))
    },
    resize({ pxPerFrame = 8 }) {
      const span = (root.clientWidth * (100 - NARROWEST_PERCENT)) / 100
      return (_, frame) => {
        root.style.right = `${bounce(frame * pxPerFrame, span)}px`
        surface.resize()
      }
    },
    idle: () => () => {},
  }

  return {
    recorder,
    backend: () => surface.backend,
    async run(scenario, options) {
      const step = scenarios[scenario](options)
      recorder.begin()
      await animate(options.durationMs, step)
      await surface.settled()
      const recording = recorder.end()
      root.style.right = "0"
      surface.resize()
      await surface.settled()
      return recording
    },
    lose: () => surface.lose(),
    bytes: () => surface.bytes(),
    lines: () => lineCount,
    dispose: () => surface.dispose(),
  }
}
