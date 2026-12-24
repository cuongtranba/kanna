import { expect, test } from "vite-plus/test"
import { createReplay } from "#e2e/research/gpu-rendering/core/replay.ts"

const TEXT = "Rows vary in height. 👩‍👩‍👧 sits beside `code`.\n\n```ts\nconst a = 1\n```\n".repeat(40)

test("every snapshot extends the one before it and the last one is the whole text", () => {
  const replay = createReplay(TEXT, 200)
  let previous = ""
  for (let elapsed = 0; elapsed <= replay.durationMs + 100; elapsed += 100) {
    const text = replay.textAt(elapsed)
    expect(text.startsWith(previous)).toBe(true)
    previous = text
  }
  expect(previous).toBe(TEXT)
})

test("four times the token rate finishes in a quarter of the time", () => {
  expect(createReplay(TEXT, 50).durationMs).toBeCloseTo(createReplay(TEXT, 200).durationMs * 4, 5)
})
