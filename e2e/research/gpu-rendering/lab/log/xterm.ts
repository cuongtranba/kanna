import "@xterm/xterm/css/xterm.css"
import { FitAddon } from "@xterm/addon-fit"
import { WebLinksAddon } from "@xterm/addon-web-links"
import { WebglAddon } from "@xterm/addon-webgl"
import { Terminal, type ITheme } from "@xterm/xterm"
import { getTerminalFontSize, getTerminalOptions } from "#client/components/chat-ui/TerminalPane.tsx"
import { toAnsi } from "#e2e/research/gpu-rendering/core/ansi.ts"
import type { Theme } from "#e2e/research/gpu-rendering/lab/log/painter.ts"
import { BYTES_PER_PIXEL } from "#e2e/research/gpu-rendering/lab/log/stageCanvas.ts"
import type { LogSurface } from "#e2e/research/gpu-rendering/lab/log/surface.ts"
import { DARK_THEME } from "#e2e/research/gpu-rendering/lab/log/theme.ts"

export type XtermBackend = "xterm-dom" | "xterm-webgl"

export interface XtermSurface extends Pick<LogSurface, "scrollTop" | "contentHeight" | "append" | "scrollTo" | "resize" | "settled" | "lose" | "bytes" | "dispose"> {
  readonly backend: XtermBackend
  write(ansi: string): void
}

interface XtermOptions {
  backend: XtermBackend
  scrollback: number
  screenReaderMode?: boolean
  theme?: Theme
}

function xtermTheme({ foreground, background, selection, colors }: Theme): ITheme {
  const [black, red, green, yellow, blue, magenta, cyan, white, brightBlack, brightRed, brightGreen, brightYellow, brightBlue, brightMagenta, brightCyan, brightWhite] = colors
  return {
    foreground, background: "transparent", cursor: foreground, cursorAccent: background, selectionBackground: selection,
    black, red, green, yellow, blue, magenta, cyan, white, brightBlack, brightRed, brightGreen, brightYellow, brightBlue, brightMagenta, brightCyan, brightWhite,
  }
}

function webglOf(host: HTMLElement): WebGL2RenderingContext | null {
  for (const canvas of host.querySelectorAll("canvas")) {
    const context = canvas.getContext("webgl2")
    if (context) return context
  }
  return null
}

export function createXtermSurface(host: HTMLElement, { backend, scrollback, screenReaderMode = false, theme = DARK_THEME }: XtermOptions): XtermSurface {
  const root = document.createElement("div")
  root.style.cssText = `width:100%;height:100%;overflow:hidden;background:${theme.background}`
  host.append(root)
  const terminal = new Terminal({ ...getTerminalOptions(scrollback, xtermTheme(theme), getTerminalFontSize(undefined)), screenReaderMode })
  const fit = new FitAddon()
  terminal.loadAddon(fit)
  terminal.loadAddon(new WebLinksAddon())
  terminal.open(root)

  let running: XtermBackend = "xterm-dom"
  let written: Promise<void> = Promise.resolve()
  let hasLines = false
  let stale = true
  const atlasPages = new Set<HTMLCanvasElement>()

  const startWebgl = () => {
    const addon = new WebglAddon()
    addon.onAddTextureAtlasCanvas((page) => atlasPages.add(page))
    addon.onRemoveTextureAtlasCanvas((page) => atlasPages.delete(page))
    addon.onContextLoss(() => {
      addon.dispose()
      atlasPages.clear()
      running = "xterm-dom"
    })
    try {
      terminal.loadAddon(addon)
      running = "xterm-webgl"
    } catch {
      addon.dispose()
    }
  }
  if (backend === "xterm-webgl") startWebgl()
  terminal.onRender(() => { stale = false })
  fit.fit()

  const rowHeight = () => (root.querySelector(".xterm-screen")?.clientHeight ?? 0) / terminal.rows
  const change = (act: () => void) => {
    stale = true
    act()
  }
  const write = (ansi: string) => change(() => {
    const text = (hasLines ? "\n" : "") + ansi
    hasLines = true
    written = new Promise((resolve) => terminal.write(text.replaceAll("\n", "\r\n"), resolve))
  })
  const rendered = () => new Promise<void>((resolve) => {
    const listener = terminal.onRender(() => {
      listener.dispose()
      resolve()
    })
    terminal.refresh(0, terminal.rows - 1)
  })

  return {
    get backend() { return running },
    get scrollTop() { return terminal.buffer.active.viewportY * rowHeight() },
    get contentHeight() { return terminal.buffer.active.length * rowHeight() },
    write,
    append: (lines) => write(toAnsi(lines)),
    scrollTo: (top) => change(() => terminal.scrollToLine(Math.round(top / rowHeight()))),
    resize: () => change(() => fit.fit()),
    async settled() {
      for (;;) {
        const latest = written
        await latest
        if (stale) await rendered()
        if (latest === written) return
      }
    },
    lose: () => webglOf(root)?.getExtension("WEBGL_lose_context")?.loseContext(),
    bytes: () => running === "xterm-dom" ? 0 : [...root.querySelectorAll("canvas"), ...atlasPages, ...atlasPages].reduce((total, { width, height }) => total + width * height * BYTES_PER_PIXEL, 0),
    dispose() {
      terminal.dispose()
      root.remove()
    },
  }
}
