import type { Frame, PaintRow, Viewport } from "#e2e/research/gpu-rendering/lab/log/painter.ts"
import { advanceOf } from "#e2e/research/gpu-rendering/lab/log/metrics.ts"
import { colorOf } from "#e2e/research/gpu-rendering/lab/log/theme.ts"

type RasterCanvas = HTMLCanvasElement | OffscreenCanvas
export type RasterContext = CanvasRenderingContext2D | OffscreenCanvasRenderingContext2D

export interface Raster {
  paint(frame: Frame): void
  readonly lost: Promise<string>
  lose(): void
}

const ADVANCE_TOLERANCE_PX = 0.05

export function prepareText(context: RasterContext, { font, dpr, cellWidth, advance }: Viewport): void {
  if (Math.abs(advanceOf(context, font) - advance) > ADVANCE_TOLERANCE_PX) throw new Error("this canvas cannot use the page's font")
  context.letterSpacing = `${cellWidth / dpr - advance}px`
  context.fontKerning = "none"
  context.textBaseline = "alphabetic"
}

export function underlineOf({ baseline, dpr }: Viewport): { top: number; height: number } {
  const height = Math.max(1, Math.round(dpr))
  return { top: baseline + height, height }
}

function drawRow(context: RasterContext, { spans, selected }: PaintRow, top: number, viewport: Viewport): void {
  const { dpr, width, cellWidth, lineHeight, baseline, theme } = viewport
  context.save()
  context.beginPath()
  context.rect(0, top, width, lineHeight)
  context.clip()
  context.fillStyle = theme.background
  context.fillRect(0, top, width, lineHeight)
  if (selected) {
    context.fillStyle = theme.selection
    context.fillRect(selected[0] * cellWidth, top, (selected[1] - selected[0]) * cellWidth, lineHeight)
  }
  const underline = underlineOf(viewport)
  for (const { text, column, cells, color, href } of spans) {
    context.fillStyle = colorOf(theme, color)
    context.setTransform(dpr, 0, 0, dpr, column * cellWidth, top + baseline)
    context.fillText(text, 0, 0)
    context.setTransform(1, 0, 0, 1, 0, 0)
    if (href !== undefined) context.fillRect(column * cellWidth, top + underline.top, cells * cellWidth, underline.height)
  }
  context.restore()
}

export function createRaster(canvas: RasterCanvas): Raster {
  const context = canvas.getContext("2d", { alpha: false })
  if (!context || !("fillText" in context)) throw new Error("this browser has no 2D canvas here")
  const lost = new Promise<string>((resolve) => canvas.addEventListener("contextlost", () => resolve("the 2D context was lost"), { once: true }))
  let last: Frame | null = null

  const topOf = (row: number, { firstRow, offset, viewport }: Frame) => (row - firstRow) * viewport.lineHeight - offset

  return {
    paint(frame) {
      const { viewport, firstRow, rows } = frame
      const { width, height, lineHeight, theme } = viewport
      if (last?.viewport.epoch !== viewport.epoch) {
        canvas.width = width
        canvas.height = height
        prepareText(context, viewport)
        last = null
      }
      const previous = last
      const shift = previous ? topOf(firstRow, frame) - topOf(firstRow, previous) : 0
      if (previous && shift !== 0 && Math.abs(shift) < height) context.drawImage(canvas, 0, shift)
      const survives = (index: number, key: number) => {
        if (!previous || previous.rows[index - previous.firstRow]?.key !== key) return false
        const top = topOf(index, previous)
        return shift === 0 || (top >= 0 && top + lineHeight <= height)
      }
      rows.forEach((row, slot) => {
        if (!survives(firstRow + slot, row.key)) drawRow(context, row, topOf(firstRow + slot, frame), viewport)
      })
      const end = Math.max(0, topOf(firstRow + rows.length, frame))
      if (end < height) {
        context.fillStyle = theme.background
        context.fillRect(0, end, width, height - end)
      }
      last = frame
    },
    lost,
    lose: () => { canvas.dispatchEvent(new Event("contextlost")) },
  }
}
