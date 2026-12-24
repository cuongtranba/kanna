import { expect, test } from "vite-plus/test"
import { logLines, streamMarkdown, transcriptMessages } from "#e2e/research/gpu-rendering/core/workload.ts"

test("the same seed gives the same transcript, stream and log, and another seed does not", () => {
  expect(transcriptMessages(500, 7)).toEqual(transcriptMessages(500, 7))
  expect(transcriptMessages(500, 7)).not.toEqual(transcriptMessages(500, 8))
  expect(streamMarkdown("mixed", 2_000, 7)).toBe(streamMarkdown("mixed", 2_000, 7))
  expect(logLines(1_000, 7)).toEqual(logLines(1_000, 7))
})

test("a transcript has the requested number of messages with unique ids and mixes prose, code and tool output", () => {
  const messages = transcriptMessages(10_000, 1)
  expect(messages).toHaveLength(10_000)
  expect(new Set(messages.map((message) => message.id)).size).toBe(10_000)
  expect(new Set(messages.map((message) => message.kind))).toEqual(new Set(["user_prompt", "assistant_text", "tool"]))
  expect(messages.some((message) => message.kind === "assistant_text" && message.text.includes("```ts"))).toBe(true)
})

test("older history built for a prepend never repeats an id of the page it joins", () => {
  const page = transcriptMessages(100, 1)
  const older = transcriptMessages(100, 1, -100)
  const ids = new Set([...older, ...page].map((message) => message.id))
  expect(ids.size).toBe(200)
})
