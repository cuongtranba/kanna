import type { LogLine } from "#e2e/research/gpu-rendering/core/workload.ts"
import type { PaintRow, RowSpan } from "#e2e/research/gpu-rendering/lab/log/painter.ts"

export type LayoutRow = Pick<PaintRow, "start" | "spans">

const RUNS = /[ -~]+(?![^ -~])|[ -~]?[^ -~]+/gu
const ON_GRID = /^[ -~]*$/
const WIDE = /^(?:\p{Emoji_Presentation}|\p{Extended_Pictographic}\uFE0F|[\u1100-\u115F\u2E80-\u303E\u3041-\uA4CF\uAC00-\uD7A3\uF900-\uFAFF\uFE30-\uFE6F\uFF00-\uFF60\uFFE0-\uFFE6\u{20000}-\u{3FFFD}])/u
const graphemes = new Intl.Segmenter(undefined, { granularity: "grapheme" })

export function isOnGrid(text: string): boolean {
  return ON_GRID.test(text)
}

export function plainText(line: LogLine): string {
  return line.map((span) => span.text).join("")
}

export function layoutLine(line: LogLine, columns: number): LayoutRow[] {
  let spans: RowSpan[] = []
  const rows: LayoutRow[] = [{ start: 0, spans }]
  let column = 0
  let offset = 0
  const place = (style: LogLine[number], text: string, cells: number) => {
    if (column > 0 && column + cells > columns) {
      spans = []
      rows.push({ start: offset, spans })
      column = 0
    }
    spans.push({ ...style, text, column, cells })
    column += cells
    offset += text.length
  }
  for (const span of line) {
    for (const [run] of span.text.matchAll(RUNS)) {
      if (!isOnGrid(run)) {
        for (const { segment } of graphemes.segment(run)) place(span, segment, WIDE.test(segment) ? 2 : 1)
        continue
      }
      for (let from = 0; from < run.length;) {
        const room = column < columns ? columns - column : columns
        const text = run.slice(from, from + room)
        place(span, text, text.length)
        from += text.length
      }
    }
  }
  return rows
}

export function countRows(line: LogLine, columns: number): number {
  let length = 0
  for (const { text } of line) {
    if (!isOnGrid(text)) return layoutLine(line, columns).length
    length += text.length
  }
  return Math.max(1, Math.ceil(length / columns))
}

export function columnAt(row: LayoutRow, offset: number): number {
  let from = row.start
  let end = 0
  for (const { text, column, cells } of row.spans) {
    if (offset < from + text.length) return column + (isOnGrid(text) ? Math.max(0, offset - from) : 0)
    from += text.length
    end = column + cells
  }
  return end
}

export function offsetAt(row: LayoutRow, column: number): number {
  let from = row.start
  for (const { text, column: left, cells } of row.spans) {
    if (column < left + cells) {
      if (isOnGrid(text)) return from + Math.max(0, Math.round(column - left))
      return column - left < cells / 2 ? from : from + text.length
    }
    from += text.length
  }
  return from
}

export function spanAt(row: LayoutRow, column: number): RowSpan | undefined {
  return row.spans.find((span) => column >= span.column && column < span.column + span.cells)
}
