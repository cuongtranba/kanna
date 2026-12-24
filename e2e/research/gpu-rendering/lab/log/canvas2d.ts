import type { Painter, Viewport } from "#e2e/research/gpu-rendering/lab/log/painter.ts"
import { createRaster } from "#e2e/research/gpu-rendering/lab/log/raster.ts"
import { BYTES_PER_PIXEL, createStageCanvas } from "#e2e/research/gpu-rendering/lab/log/stageCanvas.ts"

export function createCanvasPainter(stage: HTMLElement): Painter {
  const canvas = createStageCanvas(stage)
  const raster = createRaster(canvas.element)
  let fitted: Viewport | null = null
  return {
    paint(frame) {
      raster.paint(frame)
      if (fitted !== frame.viewport) canvas.fit(frame.viewport)
      fitted = frame.viewport
    },
    drained: () => Promise.resolve(),
    lost: raster.lost,
    lose: raster.lose,
    bytes: () => canvas.element.width * canvas.element.height * BYTES_PER_PIXEL,
    dispose() {
      canvas.remove()
      canvas.element.width = canvas.element.height = 0
    },
  }
}
