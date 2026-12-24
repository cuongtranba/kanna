import { page } from "vite-plus/test/browser"
import { createLogSurface, type LogSurface, type LogSurfaceOptions } from "#e2e/research/gpu-rendering/lab/log/surface.ts"

const mounted: { surface: { dispose(): void }; host: HTMLElement }[] = []

export function createHost(width = 800, height = 400): HTMLElement {
  const host = document.createElement("div")
  host.style.cssText = `position:fixed;left:0;top:0;width:${width}px;height:${height}px`
  document.body.append(host)
  return host
}

export function track<Surface extends { dispose(): void }>(surface: Surface, host: HTMLElement): Surface {
  mounted.push({ surface, host })
  return surface
}

export async function mountSurface(options: Partial<LogSurfaceOptions> & Pick<LogSurfaceOptions, "backend">, host = createHost()): Promise<{ surface: LogSurface; host: HTMLElement }> {
  return { surface: track(await createLogSurface(host, { mirror: true, ...options }), host), host }
}

export function unmountAll(): void {
  for (const { surface, host } of mounted.splice(0)) {
    surface.dispose()
    host.remove()
  }
}

export interface Picture {
  blocks: number[]
  ink: number
}

const BLOCK = { width: 32, height: 16 }
const SETTLING_MS = 15_000

async function stableScreenshot(element: HTMLElement): Promise<string> {
  let previous = ""
  const startedAt = performance.now()
  while (performance.now() - startedAt < SETTLING_MS) {
    const next = await page.screenshot({ element, save: false })
    if (next === previous) return next
    previous = next
  }
  throw new Error("the surface never stopped changing")
}

export async function pictureOf(element: HTMLElement): Promise<Picture> {
  const png = await stableScreenshot(element)
  const image = new Image()
  image.src = `data:image/png;base64,${png}`
  await image.decode()
  const canvas = document.createElement("canvas")
  canvas.width = image.width
  canvas.height = image.height
  const context = canvas.getContext("2d", { willReadFrequently: true })
  if (!context) throw new Error("no 2D canvas")
  context.drawImage(image, 0, 0)
  const { data } = context.getImageData(0, 0, canvas.width, canvas.height)
  const across = Math.ceil(canvas.width / BLOCK.width)
  const blocks = Array.from({ length: across * Math.ceil(canvas.height / BLOCK.height) * 3 }, () => 0)
  let inked = 0
  for (let index = 0; index < data.length; index += 4) {
    const pixel = index / 4
    const x = pixel % canvas.width
    const y = (pixel - x) / canvas.width
    const block = (Math.floor(y / BLOCK.height) * across + Math.floor(x / BLOCK.width)) * 3
    for (let channel = 0; channel < 3; channel += 1) blocks[block + channel] = (blocks[block + channel] ?? 0) + (data[index + channel] ?? 0) / (BLOCK.width * BLOCK.height)
    if ((data[index] ?? 0) + (data[index + 1] ?? 0) + (data[index + 2] ?? 0) > 150) inked += 1
  }
  return { blocks, ink: inked / (canvas.width * canvas.height) }
}

export function largestDifference(a: Picture, b: Picture): number {
  if (a.blocks.length !== b.blocks.length) return Infinity
  return a.blocks.reduce((worst, value, index) => Math.max(worst, Math.abs(value - (b.blocks[index] ?? 0))), 0)
}
