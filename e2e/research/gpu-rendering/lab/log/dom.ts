import type { Frame, Painter, PaintRow, RowSpan, Viewport } from "#e2e/research/gpu-rendering/lab/log/painter.ts"
import { isOnGrid } from "#e2e/research/gpu-rendering/lab/log/layout.ts"
import { colorOf } from "#e2e/research/gpu-rendering/lab/log/theme.ts"

const REBASE_ROWS = 4_096
const LAYER_STYLE = "position:absolute;inset:0 0 auto 0;will-change:transform;white-space:pre;font-kerning:none;font-variant-ligatures:none"
const ROW_STYLE = "position:absolute;left:0;right:0;contain:strict;background-repeat:no-repeat"

interface LiveRow {
  element: HTMLDivElement
  key: number
}

function fillSpan(slot: Element | undefined, span: RowSpan, { theme, dpr, cellWidth }: Viewport, mirror: boolean): HTMLElement {
  const tag = span.href === undefined ? "SPAN" : "A"
  const element = slot instanceof HTMLElement && slot.tagName === tag ? slot : document.createElement(tag)
  const onGrid = isOnGrid(span.text)
  element.textContent = span.text
  element.style.color = mirror ? "transparent" : colorOf(theme, span.color)
  element.style.display = onGrid ? "" : "inline-block"
  element.style.width = onGrid ? "" : `${(span.cells * cellWidth) / dpr}px`
  if (element instanceof HTMLAnchorElement && span.href !== undefined) {
    element.href = span.href
    element.target = "_blank"
    element.rel = "noopener"
    element.style.textDecoration = mirror ? "none" : "underline"
  }
  return element
}

function fillRow(row: HTMLDivElement, { spans, selected }: PaintRow, viewport: Viewport, mirror: boolean): void {
  spans.forEach((span, index) => {
    const slot = row.children[index]
    const element = fillSpan(slot, span, viewport, mirror)
    if (element === slot) return
    if (slot) slot.replaceWith(element)
    else row.append(element)
  })
  while (row.children.length > spans.length) row.lastElementChild?.remove()
  if (mirror) return
  const cell = viewport.cellWidth / viewport.dpr
  row.style.backgroundImage = selected ? `linear-gradient(${viewport.theme.selection}, ${viewport.theme.selection})` : ""
  row.style.backgroundPosition = selected ? `${selected[0] * cell}px 0` : ""
  row.style.backgroundSize = selected ? `${(selected[1] - selected[0]) * cell}px 100%` : ""
}

export function createDomPainter(stage: HTMLElement, { mirror = false } = {}): Painter {
  const layer = document.createElement("div")
  layer.setAttribute("role", "log")
  layer.setAttribute("aria-live", "off")
  layer.setAttribute("aria-label", "Log output")
  layer.style.cssText = LAYER_STYLE
  stage.append(layer)
  const live = new Map<number, LiveRow>()
  const pool: HTMLDivElement[] = []
  let base = 0
  let last: Frame | null = null

  const release = (index: number, { element }: LiveRow) => {
    element.remove()
    pool.push(element)
    live.delete(index)
  }

  const reset = ({ viewport, firstRow }: Frame) => {
    live.forEach((row, index) => release(index, row))
    const { font, dpr, cellWidth, advance, lineHeight } = viewport
    layer.style.font = font
    layer.style.lineHeight = `${lineHeight / dpr}px`
    layer.style.letterSpacing = `${cellWidth / dpr - advance}px`
    base = firstRow
  }

  const placeRows = ({ viewport, firstRow, rows }: Frame) => {
    const height = viewport.lineHeight / viewport.dpr
    live.forEach((row, index) => { if (index < firstRow || index >= firstRow + rows.length) release(index, row) })
    let next = layer.firstElementChild
    rows.forEach((row, slot) => {
      const index = firstRow + slot
      const known = live.get(index)
      const element = known?.element ?? pool.pop() ?? document.createElement("div")
      if (!known) element.style.cssText = `${ROW_STYLE};height:${height}px;top:${(index - base) * height}px`
      if (known?.key !== row.key) fillRow(element, row, viewport, mirror)
      live.set(index, { element, key: row.key })
      if (element === next) next = element.nextElementSibling
      else layer.insertBefore(element, next)
    })
  }

  return {
    paint(frame) {
      const { viewport, firstRow, rows, offset } = frame
      if (last?.viewport !== viewport || Math.abs(firstRow - base) > REBASE_ROWS) reset(frame)
      if (last?.rows !== rows || last.firstRow !== firstRow || live.size === 0) placeRows(frame)
      layer.style.transform = `translateY(${-((firstRow - base) * viewport.lineHeight + offset) / viewport.dpr}px)`
      last = frame
    },
    drained: () => Promise.resolve(),
    lost: new Promise(() => undefined),
    lose: () => undefined,
    bytes: () => 0,
    dispose: () => layer.remove(),
  }
}
