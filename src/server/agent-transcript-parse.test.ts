import { describe, expect, test } from "vite-plus/test"
import { parseAgentTranscriptLines } from "#server/agent-transcript-parse.ts"

describe("parseAgentTranscriptLines", () => {
  test("normalizes assistant text lines into transcript entries", () => {
    const line = JSON.stringify({
      type: "assistant",
      message: { id: "m1", content: [{ type: "text", text: "hello" }] },
    })
    const entries = parseAgentTranscriptLines([line])
    expect(entries.length).toBe(1)
    expect(entries[0]?.kind).toBe("assistant_text")
  })

  test("skips blank, corrupt, non-object, and unparseable lines without aborting", () => {
    const good = JSON.stringify({
      type: "assistant",
      message: { id: "m1", content: [{ type: "text", text: "kept" }] },
    })
    const entries = parseAgentTranscriptLines(['{"truncated', "", '"just a string"', "42", good])
    expect(entries.length).toBe(1)
  })

  test("returns [] for no lines", () => {
    expect(parseAgentTranscriptLines([])).toEqual([])
  })
})
