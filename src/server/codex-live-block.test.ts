import { describe, expect, test } from "vite-plus/test"
import { CodexLiveBlocks } from "#server/codex-live-block.ts"
import { LIVE_BLOCK_SUBJECT_LIMIT, LIVE_BLOCK_TEXT_LIMIT, type LiveBlock } from "#shared/live-block.ts"

function liveBlocks() {
  const published: Array<LiveBlock | null> = []
  return { live: new CodexLiveBlocks((block) => { published.push(block) }), published }
}

describe("CodexLiveBlocks text", () => {
  test("folds an item's deltas into one growing text block", () => {
    const { live, published } = liveBlocks()
    live.text("msg-1", "Hel")
    live.text("msg-1", "lo")
    expect(published.at(-1)).toEqual({ kind: "text", text: "Hello" })
  })

  test("starts a fresh text when a delta names another item", () => {
    const { live, published } = liveBlocks()
    live.text("msg-1", "Hello")
    live.text("msg-2", "Bye")
    expect(published.at(-1)).toEqual({ kind: "text", text: "Bye" })
  })

  test("keeps only the tail of a text longer than the live block limit", () => {
    const { live, published } = liveBlocks()
    live.text("msg-1", "a".repeat(LIVE_BLOCK_TEXT_LIMIT))
    live.text("msg-1", "end")
    const block = published.at(-1)
    expect(block?.kind === "text" && block.text.endsWith("end")).toBe(true)
    expect(block?.kind === "text" && block.text.length).toBe(LIVE_BLOCK_TEXT_LIMIT + 1)
  })

  test("keeps an item's text when a command's output is shown in between", () => {
    const { live, published } = liveBlocks()
    live.track("cmd-b", "Bash")
    live.text("msg-a", "Hel")
    live.output("cmd-b", "building\n")
    live.text("msg-a", "lo")
    expect(published).toEqual([
      { kind: "text", text: "Hel" },
      { kind: "tool_use", toolName: "Bash", inputChars: 0, subject: "building" },
      { kind: "text", text: "Hello" },
    ])
  })
})

describe("CodexLiveBlocks thinking", () => {
  test("folds a reasoning item's summary deltas into one growing thinking block, and a second item starts fresh", () => {
    const { live, published } = liveBlocks()
    live.thinking("rs-1", 0, "Pla")
    live.thinking("rs-1", 0, "n")
    live.thinking("rs-2", 0, "Next")
    expect(published).toEqual([
      { kind: "thinking", text: "Pla" },
      { kind: "thinking", text: "Plan" },
      { kind: "thinking", text: "Next" },
    ])
  })

  test("separates an item's summary parts with a blank line, as its entry does", () => {
    const { live, published } = liveBlocks()
    live.thinking("rs-1", 0, "read a")
    live.thinking("rs-1", 1, "then b")
    expect(published.at(-1)).toEqual({ kind: "thinking", text: "read a\n\nthen b" })
  })

  test("keeps only the tail of a summary longer than the live block limit", () => {
    const { live, published } = liveBlocks()
    live.thinking("rs-1", 0, "a".repeat(LIVE_BLOCK_TEXT_LIMIT))
    live.thinking("rs-1", 0, "end")
    const block = published.at(-1)
    expect(block?.kind === "thinking" && block.text.endsWith("end")).toBe(true)
    expect(block?.kind === "thinking" && block.text.length).toBe(LIVE_BLOCK_TEXT_LIMIT + 1)
  })

  test("leaves a completed reasoning item's block to its own entry to settle, and starts fresh after it", () => {
    const { live, published } = liveBlocks()
    live.thinking("rs-1", 0, "Plan")
    live.complete("rs-1")
    live.thinking("rs-1", 0, "Again")
    expect(published).toEqual([{ kind: "thinking", text: "Plan" }, { kind: "thinking", text: "Again" }])
  })
})

describe("CodexLiveBlocks command output", () => {
  test("shows the last non-empty line of a command's output", () => {
    const { live, published } = liveBlocks()
    live.track("cmd-1", "Bash")
    live.output("cmd-1", "PASS a\n")
    live.output("cmd-1", "PASS b\n")
    expect(published.at(-1)).toEqual({ kind: "tool_use", toolName: "Bash", inputChars: 0, subject: "PASS b" })
  })

  test("strips ANSI escape sequences, even one split across deltas", () => {
    const { live, published } = liveBlocks()
    live.track("cmd-1", "Bash")
    live.output("cmd-1", "\u001b[32mok\u001b")
    live.output("cmd-1", "[0m 12 tests\r\n")
    expect(published.at(-1)).toEqual({ kind: "tool_use", toolName: "Bash", inputChars: 0, subject: "ok 12 tests" })
  })

  test("bounds a subject longer than the live block subject limit", () => {
    const { live, published } = liveBlocks()
    live.track("cmd-1", "Bash")
    live.output("cmd-1", "x".repeat(LIVE_BLOCK_SUBJECT_LIMIT * 3))
    const block = published.at(-1)
    expect(block?.kind === "tool_use" && block.subject?.length).toBe(LIVE_BLOCK_SUBJECT_LIMIT)
  })

  test("shows the latest line of a long output from its bounded tail", () => {
    const { live, published } = liveBlocks()
    live.track("cmd-1", "Bash")
    live.output("cmd-1", "line\n".repeat(100_000))
    live.output("cmd-1", "last line")
    expect(published.at(-1)).toEqual({ kind: "tool_use", toolName: "Bash", inputChars: 0, subject: "last line" })
  })

  test("publishes nothing for output that adds no visible line, or for an item it never saw start", () => {
    const { live, published } = liveBlocks()
    live.track("cmd-1", "Bash")
    live.output("cmd-1", "same\n")
    live.output("cmd-1", "\n\n")
    live.output("cmd-unknown", "stray\n")
    expect(published).toEqual([{ kind: "tool_use", toolName: "Bash", inputChars: 0, subject: "same" }])
  })
})

describe("CodexLiveBlocks MCP progress", () => {
  test("shows the latest progress message under the tool's name", () => {
    const { live, published } = liveBlocks()
    live.track("mcp-1", "mcp__warehouse__scan")
    live.progress("mcp-1", "Scanning 12 of 30 partitions")
    expect(published.at(-1)).toEqual({ kind: "tool_use", toolName: "mcp__warehouse__scan", inputChars: 0, subject: "Scanning 12 of 30 partitions" })
  })
})

describe("CodexLiveBlocks completion", () => {
  test("clears the block when the item it shows completes", () => {
    const { live, published } = liveBlocks()
    live.track("cmd-1", "Bash")
    live.output("cmd-1", "PASS a\n")
    live.complete("cmd-1")
    expect(published.at(-1)).toBeNull()
  })

  test("pushes no clear when another item completes while a reply's text is shown", () => {
    const { live, published } = liveBlocks()
    live.track("cmd-b", "Bash")
    live.output("cmd-b", "working\n")
    live.text("msg-a", "Hello")
    live.complete("cmd-b")
    expect(published.at(-1)).toEqual({ kind: "text", text: "Hello" })
  })

  test("pushes no clear when a parallel command completes while another's output is shown", () => {
    const { live, published } = liveBlocks()
    live.track("cmd-a", "Bash")
    live.track("cmd-b", "Bash")
    live.output("cmd-b", "b\n")
    live.output("cmd-a", "a\n")
    live.complete("cmd-b")
    expect(published.at(-1)).toEqual({ kind: "tool_use", toolName: "Bash", inputChars: 0, subject: "a" })
  })

  test("leaves a completed reply's text to its own entry to settle", () => {
    const { live, published } = liveBlocks()
    live.text("msg-a", "Hello")
    live.complete("msg-a")
    expect(published).toEqual([{ kind: "text", text: "Hello" }])
  })

  test("ignores output for an item once it has completed", () => {
    const { live, published } = liveBlocks()
    live.track("cmd-1", "Bash")
    live.complete("cmd-1")
    live.output("cmd-1", "late\n")
    expect(published).toEqual([])
  })
})
