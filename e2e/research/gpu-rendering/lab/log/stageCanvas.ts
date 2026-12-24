import type { Viewport } from "#e2e/research/gpu-rendering/lab/log/painter.ts"

export const BYTES_PER_PIXEL = 4

export interface StageCanvas {
  readonly element: HTMLCanvasElement
  fit(viewport: Viewport): void
  remove(): void
}

export function createStageCanvas(stage: HTMLElement): StageCanvas {
  const element = document.createElement("canvas")
  element.setAttribute("aria-hidden", "true")
  element.style.cssText = "position:absolute;inset:0;display:block"
  stage.append(element)
  return {
    element,
    fit({ width, height, dpr }) {
      element.style.width = `${width / dpr}px`
      element.style.height = `${height / dpr}px`
    },
    remove: () => element.remove(),
  }
}
