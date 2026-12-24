import type { LogLine } from "#e2e/research/gpu-rendering/core/workload.ts"
import { createCanvasPainter } from "#e2e/research/gpu-rendering/lab/log/canvas2d.ts"
import { createOffscreenPainter } from "#e2e/research/gpu-rendering/lab/log/offscreen.ts"
import { createDomPainter } from "#e2e/research/gpu-rendering/lab/log/dom.ts"
import { bindInput } from "#e2e/research/gpu-rendering/lab/log/input.ts"
import { createViewportMeter } from "#e2e/research/gpu-rendering/lab/log/metrics.ts"
import { createLogModel, type LinePoint, type VisibleRange } from "#e2e/research/gpu-rendering/lab/log/model.ts"
import { createWebglPainter } from "#e2e/research/gpu-rendering/lab/log/webgl.ts"
import { createWebgpuPainter } from "#e2e/research/gpu-rendering/lab/log/webgpu.ts"
import type { Painter, PainterFactory, Theme } from "#e2e/research/gpu-rendering/lab/log/painter.ts"
import { DARK_THEME } from "#e2e/research/gpu-rendering/lab/log/theme.ts"

export type Backend = "dom" | "canvas2d" | "offscreen" | "webgl" | "webgpu"

export interface LogSurfaceOptions {
  backend: Backend
  mirror: boolean
  theme?: Theme
  scrollback?: number
  pixelRatio?: () => number
  onLink?: (href: string) => void
  onInput?: (text: string) => void
}

export interface LogSurface {
  readonly backend: Backend
  readonly scrollTop: number
  readonly contentHeight: number
  append(lines: readonly LogLine[]): void
  scrollTo(top: number): void
  resize(): void
  settled(): Promise<void>
  visibleRange(): VisibleRange
  selectRange(anchor: LinePoint, head: LinePoint): void
  clearSelection(): void
  copyText(): string
  lose(): void
  bytes(): number
  dispose(): void
}

const DEFAULT_SCROLLBACK = 100_000
const FALLBACK: Record<Backend, Backend> = { webgpu: "webgl", webgl: "canvas2d", offscreen: "canvas2d", canvas2d: "dom", dom: "dom" }
const PAINTERS: Record<Backend, PainterFactory> = {
  dom: createDomPainter,
  offscreen: createOffscreenPainter,
  canvas2d: createCanvasPainter,
  webgl: createWebglPainter,
  webgpu: createWebgpuPainter,
}

async function startPainter(wanted: Backend, stage: HTMLElement): Promise<{ backend: Backend; painter: Painter }> {
  try {
    return { backend: wanted, painter: await PAINTERS[wanted](stage) }
  } catch (error) {
    if (wanted === "dom") throw error
    return startPainter(FALLBACK[wanted], stage)
  }
}

function openLink(href: string): void {
  window.open(href, "_blank", "noopener")
}

export async function createLogSurface(host: HTMLElement, options: LogSurfaceOptions): Promise<LogSurface> {
  const { theme = DARK_THEME, scrollback = DEFAULT_SCROLLBACK, pixelRatio = () => devicePixelRatio, onLink = openLink, onInput } = options
  const root = document.createElement("div")
  root.style.cssText = `position:relative;width:100%;height:100%;overflow:clip;user-select:none;-webkit-user-select:none;touch-action:none;background:${theme.background}`
  host.append(root)

  const measure = createViewportMeter(theme)
  const model = createLogModel(scrollback)
  model.resize(measure(root, pixelRatio()))

  let backend = options.backend
  let painter: Painter | null = null
  let mirror: Painter | null = null
  let starting: Promise<void> = Promise.resolve()
  let pending: Promise<void> | null = null
  let disposed = false

  const draw = () => {
    if (disposed || !painter) return
    const hadFocus = root.contains(document.activeElement)
    const frame = model.frame()
    try {
      painter.paint(frame)
    } catch (error) {
      if (backend === "dom") throw error
      replace(painter)
      return
    }
    mirror?.paint(frame)
    input.place()
    if (hadFocus && !root.contains(document.activeElement)) input.focus()
  }

  const request = () => {
    pending ??= new Promise((resolve) => requestAnimationFrame(() => {
      pending = null
      try {
        draw()
      } finally {
        resolve()
      }
    }))
  }

  const change = (act: () => void) => {
    act()
    request()
  }

  const input = bindInput(root, { model, change, onLink, ...(onInput ? { onInput } : {}) })
  const stage = document.createElement("div")
  root.append(stage)

  const replace = (failed: Painter) => {
    if (disposed || painter !== failed) return
    painter = null
    failed.dispose()
    starting = start(FALLBACK[backend])
  }

  const start = async (wanted: Backend) => {
    const started = await startPainter(wanted, stage)
    if (disposed) {
      started.painter.dispose()
      return
    }
    painter = started.painter
    backend = started.backend
    if (backend === "dom") {
      mirror?.dispose()
      mirror = null
    } else if (options.mirror) mirror ??= createDomPainter(root, { mirror: true })
    void started.painter.lost.then(() => replace(started.painter))
    request()
  }

  const resize = () => change(() => model.resize(measure(root, pixelRatio())))
  const observer = new ResizeObserver(resize)
  const listeners = new AbortController()
  const watchPixelRatio = () => {
    matchMedia(`(resolution: ${devicePixelRatio}dppx)`).addEventListener("change", () => {
      resize()
      watchPixelRatio()
    }, { once: true, signal: listeners.signal })
  }

  starting = start(options.backend)
  await starting
  observer.observe(root)
  watchPixelRatio()

  return {
    get backend() { return backend },
    get scrollTop() { return model.scrollTop },
    get contentHeight() { return model.contentHeight },
    append: (lines) => change(() => model.append(lines)),
    scrollTo: (top) => change(() => model.scrollTo(top)),
    resize,
    async settled() {
      for (;;) {
        const start = starting
        await start
        await pending
        const current = painter
        await current?.drained()
        if (start === starting && !pending && current === painter) return
      }
    },
    visibleRange: () => model.visibleRange(),
    selectRange: (anchor, head) => change(() => model.select(anchor, head)),
    clearSelection: () => change(() => model.clearSelection()),
    copyText: () => model.copyText(),
    lose: () => painter?.lose(),
    bytes: () => painter?.bytes() ?? 0,
    dispose() {
      disposed = true
      observer.disconnect()
      listeners.abort()
      painter?.dispose()
      root.remove()
    },
  }
}
