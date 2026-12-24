import { expect, test } from "vite-plus/test"
import { logLines, type LogLine } from "#e2e/research/gpu-rendering/core/workload.ts"
import { createLogModel, type LogModel } from "#e2e/research/gpu-rendering/lab/log/model.ts"
import type { Viewport } from "#e2e/research/gpu-rendering/lab/log/painter.ts"

const viewport = (overrides: Partial<Viewport> = {}): Viewport => ({
  epoch: 1,
  dpr: 1,
  width: 800,
  height: 160,
  columns: 100,
  cellWidth: 8,
  lineHeight: 16,
  baseline: 12,
  advance: 7.8,
  font: "13px monospace",
  theme: { background: "black", foreground: "white", selection: "gray", colors: [] },
  ...overrides,
})

const plain = (text: string): LogLine => [{ text, color: 7 }]
const rowText = (model: LogModel) => model.frame().rows.map((row) => row.spans.map((span) => span.text).join(""))

function filled(lines: LogLine[], scrollback = 1_000, overrides: Partial<Viewport> = {}): LogModel {
  const model = createLogModel(scrollback)
  model.resize(viewport(overrides))
  model.append(lines)
  return model
}

test("wraps a long line at the column count and never splits a wide glyph", () => {
  const model = filled([plain("abcdefgh"), plain("abc\u6f22\u5b57xyz"), plain("")], 1_000, { columns: 4 })
  expect(rowText(model)).toEqual(["abcd", "efgh", "abc", "\u6f22\u5b57", "xyz", ""])
  expect(model.contentHeight).toBe(6 * 16)
})

test.each([
  { above: 0, follows: true },
  { above: 1, follows: true },
  { above: 1.25, follows: false },
  { above: 400, follows: false },
])("$above px above the tail: following is $follows after an append", ({ above, follows }) => {
  const model = filled(logLines(100, 1))
  const tail = () => model.contentHeight - 160
  model.scrollTo(tail() - above)
  const before = model.scrollTop
  model.append(logLines(7, 1, 100))
  expect(model.scrollTop).toBe(follows ? tail() : before)
})

test("dropping lines past the scrollback leaves the reader's line where it was", () => {
  const model = filled(logLines(100, 1), 100)
  model.scrollTo(80 * 16 + 5)
  const before = model.visibleRange()
  model.append(logLines(30, 1, 100))
  expect(model.visibleRange()).toEqual(before)
  expect(before.firstLine).toBeGreaterThan(30)
})

test("a narrower viewport keeps the first visible text on the first row", () => {
  const model = filled(logLines(200, 3))
  model.scrollTo(model.contentHeight / 2 + 5)
  const { firstLine } = model.visibleRange()
  const start = rowText(model)[0]?.slice(0, 20)
  model.resize(viewport({ epoch: 2, columns: 40, dpr: 2, lineHeight: 32, height: 320 }))
  expect(model.visibleRange().firstLine).toBe(firstLine)
  expect(rowText(model)[0]).toContain(start)
})

test("a viewport that follows the tail still shows it after a resize", () => {
  const model = filled(logLines(200, 3))
  model.resize(viewport({ epoch: 2, columns: 40 }))
  expect(model.visibleRange().lastLine).toBe(199)
  expect(model.scrollTop).toBe(model.contentHeight - 160)
})

test("copies the selected text across lines without the wrap points", () => {
  const model = filled([plain("abcdefgh"), plain("\u6f22\u5b57 ok"), plain("tail")], 1_000, { columns: 4 })
  model.select({ line: 2, offset: 2 }, { line: 0, offset: 3 })
  expect(model.copyText()).toBe("defgh\n\u6f22\u5b57 ok\nta")
  expect(model.frame().rows.map((row) => row.selected)).toEqual([[3, 4], [0, 4], [0, 4], [0, 3], [0, 2]])
})

test("a point in the viewport finds the character and the link under it", () => {
  const model = filled([[{ text: "go ", color: 7 }, { text: "here", color: 4, href: "https://example.test/" }]])
  expect(model.hit(8 * 4.2, 3)).toEqual({ point: { line: 0, offset: 4 }, href: "https://example.test/" })
  expect(model.hit(8 * 1.2, 3).href).toBeUndefined()
  expect(model.hit(790, 159).point).toEqual({ line: 0, offset: 7 })
})

test("only rows whose content or highlight changed get a new key", () => {
  const model = filled(logLines(100, 1), 1_000, { columns: 1_000 })
  model.scrollTo(320)
  const before = model.frame()
  expect(model.frame().rows).toBe(before.rows)
  model.scrollTo(323)
  const nudged = model.frame()
  expect(nudged.rows.slice(0, 10)).toEqual(before.rows)
  model.select({ line: 22, offset: 0 }, { line: 22, offset: 5 })
  const changed = model.frame().rows.filter((row, index) => row.key !== nudged.rows[index]?.key)
  expect(changed.map((row) => row.line)).toEqual([22])
})
