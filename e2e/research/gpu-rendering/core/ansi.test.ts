import { expect, test } from "vite-plus/test"
import { parseAnsi, toAnsi } from "#e2e/research/gpu-rendering/core/ansi.ts"
import { logLines } from "#e2e/research/gpu-rendering/core/workload.ts"

test("log lines survive the trip through terminal escape codes, links included", () => {
  const lines = logLines(200, 3)
  expect(parseAnsi(toAnsi(lines))).toEqual(lines)
})

test("a colour left open carries to the next line, and a reset ends it", () => {
  expect(parseAnsi("\u001b[31mred\nstill\u001b[0m plain")).toEqual([
    [{ text: "red", color: 1 }],
    [{ text: "still", color: 1 }, { text: " plain", color: 7 }],
  ])
})
