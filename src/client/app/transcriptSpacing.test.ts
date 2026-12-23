import { describe, expect, test } from "vite-plus/test"
import type { HydratedTranscriptMessage } from "#shared/transcript-types.ts"
import { buildResolvedTranscriptRows } from "#client/app/KannaTranscript.tsx"
import { NO_LATEST_TOOL_IDS, getLatestToolIds, type LatestToolIds } from "#client/app/derived.ts"
import {
  TRANSCRIPT_GAP_CLASS,
  TRANSCRIPT_ROW_TONE_BY_MESSAGE_KIND,
  buildTranscriptGapClassMap,
  getTranscriptGapAboveForTones,
  type TranscriptRowTone,
} from "#client/app/transcriptSpacing.ts"

const ALL_TONES: TranscriptRowTone[] = ["user", "assistant", "tool", "chrome", "card"]

describe("getTranscriptGapAboveForTones", () => {
  test("the first row has no gap above it", () => {
    for (const tone of ALL_TONES) {
      expect(getTranscriptGapAboveForTones(null, tone)).toBe(0)
    }
  })

  test("consecutive tool activity collapses to zero", () => {
    expect(getTranscriptGapAboveForTones("tool", "tool")).toBe(0)
  })

  test("tool activity hugs the assistant prose it belongs to", () => {
    expect(getTranscriptGapAboveForTones("assistant", "tool")).toBe(4)
    expect(getTranscriptGapAboveForTones("tool", "assistant")).toBe(4)
  })

  test("a new user turn gets the widest separation from what came before", () => {
    expect(getTranscriptGapAboveForTones("assistant", "user")).toBe(28)
    expect(getTranscriptGapAboveForTones("tool", "user")).toBe(28)
    expect(getTranscriptGapAboveForTones("card", "user")).toBe(28)
  })

  test("the reply under a user turn sits just inside the turn boundary", () => {
    expect(getTranscriptGapAboveForTones("user", "assistant")).toBe(26)
    expect(getTranscriptGapAboveForTones("user", "tool")).toBe(26)
    expect(getTranscriptGapAboveForTones("user", "card")).toBe(26)
  })

  test("stacked user messages stay tight", () => {
    expect(getTranscriptGapAboveForTones("user", "user")).toBe(4)
  })

  test("assistant prose blocks breathe less than turn boundaries", () => {
    expect(getTranscriptGapAboveForTones("assistant", "assistant")).toBe(16)
  })

  test("chrome meta lines hug the content on both sides", () => {
    expect(getTranscriptGapAboveForTones("assistant", "chrome")).toBe(4)
    expect(getTranscriptGapAboveForTones("chrome", "assistant")).toBe(4)
    expect(getTranscriptGapAboveForTones("tool", "chrome")).toBe(4)
  })

  test("a chrome line between a user turn and its reply fits inside the 26 px turn gap instead of widening it", () => {
    const chromeLineHeight = 18
    expect(getTranscriptGapAboveForTones("user", "chrome") + chromeLineHeight + getTranscriptGapAboveForTones("chrome", "assistant")).toBe(getTranscriptGapAboveForTones("user", "assistant"))
  })

  test("stacked chrome meta lines sit closer than chrome and content so they read as one block", () => {
    expect(getTranscriptGapAboveForTones("chrome", "chrome")).toBe(0)
  })

  test("chrome beats the tool-run rule so a result still separates from its tools", () => {
    expect(getTranscriptGapAboveForTones("chrome", "tool")).toBe(4)
  })

  test("cards fall back to the default rhythm", () => {
    expect(getTranscriptGapAboveForTones("card", "card")).toBe(18)
    expect(getTranscriptGapAboveForTones("assistant", "card")).toBe(18)
    expect(getTranscriptGapAboveForTones("card", "tool")).toBe(18)
  })

  test("every tone pair resolves to a value on the design spacing scale", () => {
    const allowed = new Set([0, 4, 8, 16, 18, 26, 28])
    for (const above of [...ALL_TONES, null]) {
      for (const below of ALL_TONES) {
        expect(allowed.has(getTranscriptGapAboveForTones(above, below))).toBe(true)
      }
    }
  })
})

describe("TRANSCRIPT_GAP_CLASS", () => {
  test("maps every gap value to a literal static class", () => {
    expect(TRANSCRIPT_GAP_CLASS[0]).toBe("pb-0")
    expect(TRANSCRIPT_GAP_CLASS[4]).toBe("pb-1")
    expect(TRANSCRIPT_GAP_CLASS[8]).toBe("pb-2")
    expect(TRANSCRIPT_GAP_CLASS[16]).toBe("pb-4")
    expect(TRANSCRIPT_GAP_CLASS[18]).toBe("pb-4.5")
    expect(TRANSCRIPT_GAP_CLASS[26]).toBe("pb-6.5")
    expect(TRANSCRIPT_GAP_CLASS[28]).toBe("pb-7")
    for (const value of Object.values(TRANSCRIPT_GAP_CLASS)) {
      expect(value).not.toContain("[")
    }
  })

  test("covers every gap the table can produce", () => {
    for (const above of [...ALL_TONES, null]) {
      for (const below of ALL_TONES) {
        expect(TRANSCRIPT_GAP_CLASS[getTranscriptGapAboveForTones(above, below)]).toBeTypeOf("string")
      }
    }
  })
})

describe("buildTranscriptGapClassMap over real resolved rows", () => {
  const at = (index: number) => new Date(1700000000000 + index * 1000).toISOString()

  function userPrompt(id: string): HydratedTranscriptMessage {
    return { id, kind: "user_prompt", content: `ask ${id}`, timestamp: at(0) }
  }

  function assistantText(id: string): HydratedTranscriptMessage {
    return { id, kind: "assistant_text", text: `say ${id}`, timestamp: at(1) }
  }

  function bashTool(id: string): HydratedTranscriptMessage {
    return {
      id,
      kind: "tool",
      toolKind: "bash",
      toolName: "Bash",
      toolId: id,
      input: { command: `echo ${id}`, description: `Run ${id}` },
      timestamp: at(2),
    }
  }

  function finished(id: string, durationMs: number): HydratedTranscriptMessage {
    return { id, kind: "result", success: true, result: "", durationMs, timestamp: at(3) }
  }

  function gapsFor(messages: HydratedTranscriptMessage[], latestToolIds: LatestToolIds = NO_LATEST_TOOL_IDS) {
    const rows = buildResolvedTranscriptRows(messages, {
      isLoading: false,
      latestToolIds,
    })
    const gapById = buildTranscriptGapClassMap(rows)
    return rows.map((row) => gapById.get(row.id))
  }

  test("a gap is bottom padding alone: no rule, border or top space between rows", () => {
    for (const gapClass of Object.values(TRANSCRIPT_GAP_CLASS)) {
      expect(gapClass).toMatch(/^pb-\d+(\.\d+)?$/)
    }
  })

  test("the gap between two rows belongs to the upper row, so older rows put above the first row never move it", () => {
    const window = gapsFor([userPrompt("u2"), assistantText("a2")])
    const withOlder = gapsFor([userPrompt("u1"), assistantText("a1"), userPrompt("u2"), assistantText("a2")])
    expect(withOlder.slice(2)).toEqual(window)
  })

  test("a completed turn's status box sits a card gap below the reply, while a plain duration line keeps hugging it", () => {
    const completed = [userPrompt("u1"), assistantText("a1"), finished("r1", 5)]
    expect(gapsFor(completed, getLatestToolIds(completed))[1]).toBe("pb-4.5")
    expect(gapsFor([userPrompt("u1"), assistantText("a1"), finished("r1", 600_000)])[1]).toBe("pb-1")
  })

  test("the last row never carries a gap", () => {
    expect(gapsFor([userPrompt("u1")])[0]).toBe("pb-0")
  })

  test("a user turn followed by assistant prose then tools reads as one descending block", () => {
    const gaps = gapsFor([
      userPrompt("u1"),
      assistantText("a1"),
      bashTool("t1"),
      bashTool("t2"),
      bashTool("t3"),
    ])
    expect(gaps[0]).toBe("pb-6.5")
    expect(gaps[1]).toBe("pb-1")
    expect(gaps[2]).toBe("pb-0")
    expect(gaps).toHaveLength(3)
  })

  test("a second user turn is fully separated from the tools above it", () => {
    const gaps = gapsFor([userPrompt("u1"), bashTool("t1"), userPrompt("u2")])
    expect(gaps[0]).toBe("pb-6.5")
    expect(gaps[1]).toBe("pb-7")
    expect(gaps.at(-1)).toBe("pb-0")
  })

  test("every row receives a gap class", () => {
    const gaps = gapsFor([
      userPrompt("u1"),
      assistantText("a1"),
      bashTool("t1"),
      bashTool("t2"),
      userPrompt("u2"),
      assistantText("a2"),
    ])
    for (const gap of gaps) expect(gap).toBeTypeOf("string")
  })
})

describe("TRANSCRIPT_ROW_TONE_BY_MESSAGE_KIND", () => {
  const EVERY_KIND: HydratedTranscriptMessage["kind"][] = [
    "user_prompt",
    "system_init",
    "account_info",
    "assistant_text",
    "assistant_thinking",
    "api_error",
    "policy_refusal",
    "result",
    "status",
    "context_window_updated",
    "compact_boundary",
    "compact_summary",
    "context_cleared",
    "interrupted",
    "memory_loaded",
    "unknown",
    "auto_continue_prompt",
    "pending_tool_request",
    "tool",
  ]

  test("assigns a tone to every message kind", () => {
    for (const kind of EVERY_KIND) {
      expect(ALL_TONES).toContain(TRANSCRIPT_ROW_TONE_BY_MESSAGE_KIND[kind])
    }
  })

  test("classifies the load-bearing kinds", () => {
    expect(TRANSCRIPT_ROW_TONE_BY_MESSAGE_KIND.user_prompt).toBe("user")
    expect(TRANSCRIPT_ROW_TONE_BY_MESSAGE_KIND.assistant_text).toBe("assistant")
    expect(TRANSCRIPT_ROW_TONE_BY_MESSAGE_KIND.assistant_thinking).toBe("assistant")
    expect(TRANSCRIPT_ROW_TONE_BY_MESSAGE_KIND.tool).toBe("tool")
    expect(TRANSCRIPT_ROW_TONE_BY_MESSAGE_KIND.result).toBe("chrome")
    expect(TRANSCRIPT_ROW_TONE_BY_MESSAGE_KIND.context_cleared).toBe("chrome")
    expect(TRANSCRIPT_ROW_TONE_BY_MESSAGE_KIND.compact_boundary).toBe("chrome")
    expect(TRANSCRIPT_ROW_TONE_BY_MESSAGE_KIND.api_error).toBe("card")
  })
})
