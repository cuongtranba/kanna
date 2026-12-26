import { describe, expect, test } from "vite-plus/test"
import { CodexLiveText } from "#server/codex-live-block.ts"
import { LIVE_BLOCK_TEXT_LIMIT } from "#shared/live-block.ts"

describe("CodexLiveText", () => {
  test("folds an item's deltas into one growing text block", () => {
    const live = new CodexLiveText()
    live.append("msg-1", "Hel")
    expect(live.append("msg-1", "lo")).toEqual({ kind: "text", text: "Hello" })
  })

  test("starts a fresh text when a delta names another item", () => {
    const live = new CodexLiveText()
    live.append("msg-1", "Hello")
    expect(live.append("msg-2", "Bye")).toEqual({ kind: "text", text: "Bye" })
  })

  test("keeps only the tail of a text longer than the live block limit", () => {
    const live = new CodexLiveText()
    live.append("msg-1", "a".repeat(LIVE_BLOCK_TEXT_LIMIT))
    const block = live.append("msg-1", "end")
    expect(block.kind === "text" && block.text.endsWith("end")).toBe(true)
    expect(block.kind === "text" && block.text.length).toBe(LIVE_BLOCK_TEXT_LIMIT + 1)
  })
})
