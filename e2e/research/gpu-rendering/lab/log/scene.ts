import { isOnGrid } from "#e2e/research/gpu-rendering/lab/log/layout.ts"
import type { PaintRow, Viewport } from "#e2e/research/gpu-rendering/lab/log/painter.ts"
import { prepareText, underlineOf } from "#e2e/research/gpu-rendering/lab/log/raster.ts"
import { BYTES_PER_PIXEL } from "#e2e/research/gpu-rendering/lab/log/stageCanvas.ts"
import { colorOf } from "#e2e/research/gpu-rendering/lab/log/theme.ts"

export interface AtlasPatch {
  size: number
  top: number
  height: number
  pixels: Uint8ClampedArray<ArrayBuffer>
}

export interface SceneUpdate {
  instances: Int16Array<ArrayBuffer> | null
  atlas: AtlasPatch | null
  count: number
}

export interface Scene {
  readonly background: readonly [red: number, green: number, blue: number]
  update(rows: readonly PaintRow[]): SceneUpdate
  bytes(): number
}

export const VALUES_PER_INSTANCE = 8
export const INSTANCE_BYTES = VALUES_PER_INSTANCE * Int16Array.BYTES_PER_ELEMENT
const FIRST_ATLAS_SIZE = 1_024
const LARGEST_ATLAS_SIZE = 4_096
const SOLID_CELLS = 1

type Tile = readonly [left: number, top: number]

function createAtlas(viewport: Viewport, size: number) {
  const { dpr, cellWidth, lineHeight, baseline } = viewport
  const canvas = new OffscreenCanvas(size, size)
  const context = canvas.getContext("2d", { willReadFrequently: true })
  if (!context) throw new Error("this browser has no 2D canvas for the glyph atlas")
  prepareText(context, viewport)
  const tiles = new Map<string, Tile>()
  let left = 0
  let top = 0
  let dirtyFrom = 0
  let full = false

  const tile = (key: string, color: string, cells: number, draw: () => void): Tile => {
    const known = tiles.get(key)
    if (known) return known
    const width = cells * cellWidth
    if (left + width > size) {
      left = 0
      top += lineHeight
    }
    if (top + lineHeight > size) {
      full = true
      return [0, 0]
    }
    const made: Tile = [left, top]
    context.save()
    context.beginPath()
    context.rect(left, top, width, lineHeight)
    context.clip()
    context.fillStyle = color
    context.setTransform(dpr, 0, 0, dpr, left, top + baseline)
    draw()
    context.restore()
    tiles.set(key, made)
    left += width
    return made
  }

  return {
    size,
    glyph: (text: string, color: string, cells: number) => tile(color + text, color, cells, () => context.fillText(text, 0, 0)),
    solid: (color: string) => tile(color, color, SOLID_CELLS, () => context.fillRect(0, -baseline, cellWidth, lineHeight)),
    isFull: () => full,
    takePatch(): AtlasPatch | null {
      const height = Math.min(size, top + lineHeight) - dirtyFrom
      const patch = { size, top: dirtyFrom, height, pixels: context.getImageData(0, dirtyFrom, size, height).data }
      dirtyFrom = top
      return patch
    },
    glyphs: () => tiles.size,
  }
}

function backgroundOf({ theme }: Viewport): Scene["background"] {
  const context = new OffscreenCanvas(1, 1).getContext("2d")
  if (!context) throw new Error("this browser has no 2D canvas to read a colour with")
  context.fillStyle = theme.background
  context.fillRect(0, 0, 1, 1)
  const [red = 0, green = 0, blue = 0] = context.getImageData(0, 0, 1, 1).data
  return [red / 255, green / 255, blue / 255]
}

export function createScene(viewport: Viewport): Scene {
  const { cellWidth, lineHeight, theme } = viewport
  const underline = underlineOf(viewport)
  let atlas = createAtlas(viewport, FIRST_ATLAS_SIZE)
  let encoded = new WeakMap<PaintRow, Int16Array>()
  let instances = new Int16Array(0)
  let shown: readonly PaintRow[] | null = null
  let glyphs = 0
  let count = 0

  const encode = ({ spans, selected }: PaintRow): Int16Array => {
    const values: number[] = []
    if (selected) values.push(selected[0] * cellWidth, 0, (selected[1] - selected[0]) * cellWidth, lineHeight, ...atlas.solid(theme.selection), 1, 1)
    for (const { text, column, cells, color: index, href } of spans) {
      const color = colorOf(theme, index)
      if (isOnGrid(text)) {
        for (let at = 0; at < text.length; at += 1) {
          const character = text.charAt(at)
          if (character !== " ") values.push((column + at) * cellWidth, 0, cellWidth, lineHeight, ...atlas.glyph(character, color, 1), cellWidth, lineHeight)
        }
      } else values.push(column * cellWidth, 0, cells * cellWidth, lineHeight, ...atlas.glyph(text, color, cells), cells * cellWidth, lineHeight)
      if (href !== undefined) values.push(column * cellWidth, underline.top, cells * cellWidth, underline.height, ...atlas.solid(color), 1, 1)
    }
    return Int16Array.from(values)
  }

  const chunksOf = (rows: readonly PaintRow[]) => rows.map((row) => {
    const chunk = encoded.get(row) ?? encode(row)
    encoded.set(row, chunk)
    return chunk
  })

  const fittingChunksOf = (rows: readonly PaintRow[]) => {
    let chunks = chunksOf(rows)
    for (let size = atlas.size; atlas.isFull() && size <= LARGEST_ATLAS_SIZE; size *= 2) {
      atlas = createAtlas(viewport, Math.min(LARGEST_ATLAS_SIZE, size * 2))
      encoded = new WeakMap()
      glyphs = 0
      chunks = chunksOf(rows)
    }
    return chunks
  }

  return {
    background: backgroundOf(viewport),
    update(rows) {
      if (rows === shown) return { instances: null, atlas: null, count }
      shown = rows
      const chunks = fittingChunksOf(rows)
      const length = chunks.reduce((total, chunk) => total + chunk.length, 0)
      if (instances.length < length) instances = new Int16Array(length * 2)
      let end = 0
      chunks.forEach((chunk, slot) => {
        instances.set(chunk, end)
        for (let y = end + 1; y < end + chunk.length; y += VALUES_PER_INSTANCE) instances[y] = (instances[y] ?? 0) + slot * lineHeight
        end += chunk.length
      })
      count = length / VALUES_PER_INSTANCE
      const patch = atlas.glyphs() === glyphs ? null : atlas.takePatch()
      glyphs = atlas.glyphs()
      return { instances: instances.subarray(0, length), atlas: patch, count }
    },
    bytes: () => 2 * atlas.size * atlas.size * BYTES_PER_PIXEL + 2 * instances.byteLength,
  }
}
