import type { LogLine } from "#e2e/research/gpu-rendering/core/workload.ts"
import type { Frame, PaintRow, Viewport } from "#e2e/research/gpu-rendering/lab/log/painter.ts"
import { columnAt, countRows, layoutLine, offsetAt, plainText, spanAt } from "#e2e/research/gpu-rendering/lab/log/layout.ts"

export interface LinePoint {
  line: number
  offset: number
}

export interface VisibleRange {
  firstLine: number
  lastLine: number
  offsetPx: number
}

export interface LogModel {
  append(lines: readonly LogLine[]): void
  resize(viewport: Viewport): void
  scrollTo(top: number): void
  select(anchor: LinePoint, head: LinePoint): void
  selectAll(): void
  clearSelection(): void
  copyText(): string
  hit(x: number, y: number): { point: LinePoint; href?: string }
  frame(): Frame
  visibleRange(): VisibleRange
  tail(): { x: number; y: number }
  readonly scrollTop: number
  readonly contentHeight: number
}

const TAIL_SLACK_PX = 1

function isBefore(a: LinePoint, b: LinePoint): boolean {
  return a.line < b.line || (a.line === b.line && a.offset < b.offset)
}

function sameRange(a: PaintRow["selected"], b: PaintRow["selected"]): boolean {
  return a === b || (a !== null && b !== null && a[0] === b[0] && a[1] === b[1])
}

export function createLogModel(scrollback: number): LogModel {
  const lines: LogLine[] = []
  const starts: number[] = []
  let viewport: Viewport | null = null
  let droppedLines = 0
  let endRow = 0
  let top = 0
  let following = true
  let selection: { from: LinePoint; to: LinePoint } | null = null
  let last: Frame | null = null
  let nextKey = 0

  const view = () => {
    if (!viewport) throw new Error("resize() comes before the first frame")
    return viewport
  }
  const originRow = () => starts[0] ?? endRow
  const rowHeight = () => view().lineHeight / view().dpr
  const contentHeight = () => (endRow - originRow()) * rowHeight()
  const maxTop = () => Math.max(0, contentHeight() - view().height / view().dpr)
  const moveTo = (next: number) => { top = following ? maxTop() : Math.min(maxTop(), Math.max(0, next)) }
  const lineAt = (index: number) => lines[index] ?? []

  const indexOfRow = (row: number) => {
    let low = 0
    let high = lines.length - 1
    while (low < high) {
      const middle = Math.ceil((low + high) / 2)
      if ((starts[middle] ?? 0) <= row) low = middle
      else high = middle - 1
    }
    return low
  }

  const layoutRow = (row: number) => {
    const index = indexOfRow(row)
    const { start, spans } = layoutLine(lineAt(index), view().columns)[row - (starts[index] ?? 0)] ?? { start: 0, spans: [] }
    return { line: droppedLines + index, start, spans }
  }

  const highlight = (row: Omit<PaintRow, "key" | "selected">): PaintRow["selected"] => {
    if (!selection || row.line < selection.from.line || row.line > selection.to.line) return null
    const from = row.line === selection.from.line ? columnAt(row, selection.from.offset) : 0
    const to = columnAt(row, row.line === selection.to.line ? selection.to.offset : Infinity)
    return from < to ? [from, to] : null
  }

  const paintRow = (row: number): PaintRow => {
    const known = last?.viewport === viewport ? last?.rows[row - last.firstRow] : undefined
    const base = known ?? layoutRow(row)
    const selected = highlight(base)
    if (known && sameRange(known.selected, selected)) return known
    return { ...base, selected, key: (nextKey += 1) }
  }

  const rebuild = () => {
    endRow = originRow()
    lines.forEach((line, index) => {
      starts[index] = endRow
      endRow += countRows(line, view().columns)
    })
  }

  const firstRow = () => originRow() + Math.floor(Math.round(top * view().dpr) / view().lineHeight)

  const trim = () => {
    const extra = lines.length - scrollback
    if (extra <= 0) return
    const removedRows = (starts[extra] ?? endRow) - originRow()
    lines.splice(0, extra)
    starts.splice(0, extra)
    droppedLines += extra
    top -= removedRows * rowHeight()
    if (!selection) return
    const floor = { line: droppedLines, offset: 0 }
    if (!isBefore(floor, selection.to)) selection = null
    else if (isBefore(selection.from, floor)) selection = { ...selection, from: floor }
  }

  const frame = (): Frame => {
    const { dpr, height, lineHeight } = view()
    const first = firstRow()
    const offset = Math.round(top * dpr) % lineHeight
    const count = Math.min(Math.ceil((height + offset) / lineHeight), endRow - first)
    const rows = Array.from({ length: Math.max(0, count) }, (_, slot) => paintRow(first + slot))
    const unchanged = last !== null && last.rows.length === rows.length && rows.every((row, slot) => row === last?.rows[slot])
    last = { viewport: view(), firstRow: first, rows: unchanged && last ? last.rows : rows, offset }
    return last
  }

  return {
    append(added) {
      const { columns } = view()
      for (const line of added) {
        lines.push(line)
        starts.push(endRow)
        endRow += countRows(line, columns)
      }
      trim()
      moveTo(top)
    },
    resize(next) {
      if (!viewport || lines.length === 0) {
        viewport = next
        return
      }
      if (next === viewport) return
      const first = firstRow()
      const { line, start } = layoutRow(first)
      const intoRow = top / rowHeight() - (first - originRow())
      viewport = next
      rebuild()
      const index = line - droppedLines
      const row = layoutLine(lineAt(index), next.columns).findLastIndex((candidate) => candidate.start <= start)
      moveTo(((starts[index] ?? 0) - originRow() + row + intoRow) * rowHeight())
    },
    scrollTo(next) {
      following = maxTop() - next <= TAIL_SLACK_PX
      top = Math.min(maxTop(), Math.max(0, next))
    },
    select(anchor, head) {
      selection = isBefore(anchor, head) ? { from: anchor, to: head } : isBefore(head, anchor) ? { from: head, to: anchor } : null
    },
    selectAll() {
      const index = lines.length - 1
      if (index >= 0) selection = { from: { line: droppedLines, offset: 0 }, to: { line: droppedLines + index, offset: plainText(lineAt(index)).length } }
    },
    clearSelection() { selection = null },
    copyText() {
      if (!selection) return ""
      const { from, to } = selection
      return lines.slice(from.line - droppedLines, to.line - droppedLines + 1).map((line, index) => {
        const id = from.line + index
        return plainText(line).slice(id === from.line ? from.offset : 0, id === to.line ? to.offset : undefined)
      }).join("\n")
    },
    hit(x, y) {
      const { dpr, cellWidth } = view()
      if (lines.length === 0) return { point: { line: droppedLines, offset: 0 } }
      const row = layoutRow(Math.min(endRow - 1, Math.max(originRow(), originRow() + Math.floor((y + top) / rowHeight()))))
      const column = (x * dpr) / cellWidth
      const href = spanAt(row, column)?.href
      return { point: { line: row.line, offset: offsetAt(row, column) }, ...(href === undefined ? {} : { href }) }
    },
    frame,
    visibleRange() {
      const { rows, firstRow: first } = frame()
      const firstLine = rows[0]?.line ?? droppedLines
      const lineTop = ((starts[firstLine - droppedLines] ?? first) - originRow()) * rowHeight()
      return { firstLine, lastLine: rows.at(-1)?.line ?? droppedLines, offsetPx: lineTop - top }
    },
    tail() {
      const { cellWidth, dpr } = view()
      const y = Math.max(0, contentHeight() - rowHeight())
      return { x: lines.length === 0 ? 0 : (columnAt(layoutRow(endRow - 1), Infinity) * cellWidth) / dpr, y: y - top }
    },
    get scrollTop() { return top },
    get contentHeight() { return contentHeight() },
  }
}
