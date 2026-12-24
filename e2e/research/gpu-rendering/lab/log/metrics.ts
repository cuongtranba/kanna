import type { Theme, Viewport } from "#e2e/research/gpu-rendering/lab/log/painter.ts"
import { LOG_FONT_FAMILY, LOG_FONT_SIZE } from "#e2e/research/gpu-rendering/lab/log/theme.ts"

export type ViewportMeter = (host: HTMLElement, dpr: number) => Viewport

const SAMPLE = "W".repeat(32)
const MINIMUM_COLUMNS = 2

export function advanceOf(context: CanvasRenderingContext2D | OffscreenCanvasRenderingContext2D, font: string): number {
  context.font = font
  return context.measureText(SAMPLE).width / SAMPLE.length
}

function installedFont(context: CanvasRenderingContext2D): string {
  const size = `${LOG_FONT_SIZE}px`
  const advance = advanceOf(context, `${size} ${LOG_FONT_FAMILY}`)
  const family = LOG_FONT_FAMILY.split(", ").find((candidate) => advanceOf(context, `${size} ${candidate}`) === advance)
  return `${size} ${family ?? "monospace"}, monospace`
}

export function createViewportMeter(theme: Theme): ViewportMeter {
  const context = document.createElement("canvas").getContext("2d")
  if (!context) throw new Error("this browser has no 2D canvas to measure text with")
  const font = installedFont(context)
  const advance = advanceOf(context, font)
  const { fontBoundingBoxAscent: ascent, fontBoundingBoxDescent: descent } = context.measureText(SAMPLE)
  let last: Viewport | null = null

  return (host, dpr) => {
    const width = Math.max(1, Math.round(host.clientWidth * dpr))
    const height = Math.max(1, Math.round(host.clientHeight * dpr))
    if (last?.dpr === dpr && last.width === width && last.height === height) return last
    const cellWidth = Math.max(1, Math.round(advance * dpr))
    const lineHeight = Math.ceil((ascent + descent) * dpr)
    last = {
      epoch: (last?.epoch ?? 0) + 1,
      dpr,
      width,
      height,
      columns: Math.max(MINIMUM_COLUMNS, Math.floor(width / cellWidth)),
      cellWidth,
      lineHeight,
      baseline: Math.round((lineHeight - (ascent + descent) * dpr) / 2 + ascent * dpr),
      advance,
      font,
      theme,
    }
    return last
  }
}
