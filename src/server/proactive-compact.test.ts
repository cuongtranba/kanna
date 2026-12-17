import { describe, expect, test } from "vite-plus/test"
import type { TranscriptEntry } from "#shared/types.ts"
import {
  AUTOCOMPACT_BUFFER_TOKENS,
  MAX_CONSECUTIVE_AUTOCOMPACT_FAILURES,
  MAX_OUTPUT_TOKENS_FOR_SUMMARY,
  getAutoCompactPctOverride,
  getAutoCompactThreshold,
  getEffectiveContextWindow,
  getLatestContextWindowUsage,
  scanLatestContextWindowUsage,
  shouldProactivelyCompact,
} from "#server/proactive-compact.ts"

const usageEntry = (usedTokens: number, maxTokens: number, createdAt = 0): TranscriptEntry => ({
  _id: `u-${createdAt}`,
  createdAt,
  kind: "context_window_updated",
  usage: { usedTokens, maxTokens, compactsAutomatically: false },
} as TranscriptEntry)

const compactBoundary = (createdAt = 0): TranscriptEntry => ({
  _id: `cb-${createdAt}`,
  createdAt,
  kind: "compact_boundary",
} as TranscriptEntry)

describe("proactive compact against the CLI's reported threshold", () => {
  test("a reported auto-compact threshold decides, not the model window", () => {
    expect(shouldProactivelyCompact({ usedTokens: 366_999, maxTokens: 1_000_000, autoCompactThreshold: 367_000 })).toBe(false)
    expect(shouldProactivelyCompact({ usedTokens: 367_000, maxTokens: 1_000_000, autoCompactThreshold: 367_000 })).toBe(true)
  })

  test("without a reported threshold the model-window formula still applies", () => {
    expect(shouldProactivelyCompact({ usedTokens: 400_000, maxTokens: 1_000_000 })).toBe(false)
    expect(shouldProactivelyCompact({ usedTokens: getAutoCompactThreshold(1_000_000), maxTokens: 1_000_000 })).toBe(true)
  })
})

describe("proactive-compact thresholds", () => {
  test("effective window subtracts the reserved summary tokens", () => {
    expect(getEffectiveContextWindow(200_000)).toBe(200_000 - MAX_OUTPUT_TOKENS_FOR_SUMMARY)
  })

  test("reserved is capped at MAX_OUTPUT_TOKENS_FOR_SUMMARY", () => {
    expect(getEffectiveContextWindow(200_000, 64_000)).toBe(200_000 - MAX_OUTPUT_TOKENS_FOR_SUMMARY)
    expect(getEffectiveContextWindow(200_000, 4_000)).toBe(200_000 - 4_000)
  })

  test("autocompact threshold = effective - 13k buffer", () => {
    expect(getAutoCompactThreshold(200_000))
      .toBe(200_000 - MAX_OUTPUT_TOKENS_FOR_SUMMARY - AUTOCOMPACT_BUFFER_TOKENS)
  })

  test("never returns negative", () => {
    expect(getEffectiveContextWindow(5_000)).toBe(0)
    expect(getAutoCompactThreshold(5_000)).toBe(0)
  })

  test("1M context window threshold matches upstream ry8(): window - 20k - 13k", () => {
    expect(getAutoCompactThreshold(1_000_000))
      .toBe(1_000_000 - MAX_OUTPUT_TOKENS_FOR_SUMMARY - AUTOCOMPACT_BUFFER_TOKENS)
  })
})

describe("CLAUDE_AUTOCOMPACT_PCT_OVERRIDE", () => {
  test("unset → undefined", () => {
    expect(getAutoCompactPctOverride({})).toBeUndefined()
  })

  test("non-numeric / out-of-range → undefined (mirrors upstream guard)", () => {
    expect(getAutoCompactPctOverride({ CLAUDE_AUTOCOMPACT_PCT_OVERRIDE: "abc" })).toBeUndefined()
    expect(getAutoCompactPctOverride({ CLAUDE_AUTOCOMPACT_PCT_OVERRIDE: "0" })).toBeUndefined()
    expect(getAutoCompactPctOverride({ CLAUDE_AUTOCOMPACT_PCT_OVERRIDE: "-5" })).toBeUndefined()
    expect(getAutoCompactPctOverride({ CLAUDE_AUTOCOMPACT_PCT_OVERRIDE: "101" })).toBeUndefined()
  })

  test("valid pct parsed", () => {
    expect(getAutoCompactPctOverride({ CLAUDE_AUTOCOMPACT_PCT_OVERRIDE: "70" })).toBe(70)
    expect(getAutoCompactPctOverride({ CLAUDE_AUTOCOMPACT_PCT_OVERRIDE: "100" })).toBe(100)
  })

  test("pct override caps below default threshold (upstream Math.min)", () => {
    const env = { CLAUDE_AUTOCOMPACT_PCT_OVERRIDE: "70" }
    expect(getAutoCompactThreshold(200_000, MAX_OUTPUT_TOKENS_FOR_SUMMARY, env))
      .toBe(Math.floor(180_000 * 0.7))
  })

  test("pct=100 yields the default threshold (override can only lower)", () => {
    const env = { CLAUDE_AUTOCOMPACT_PCT_OVERRIDE: "100" }
    expect(getAutoCompactThreshold(200_000, MAX_OUTPUT_TOKENS_FOR_SUMMARY, env))
      .toBe(getAutoCompactThreshold(200_000, MAX_OUTPUT_TOKENS_FOR_SUMMARY, {}))
  })
})

describe("shouldProactivelyCompact", () => {
  test("returns false when usage is null", () => {
    expect(shouldProactivelyCompact(null)).toBe(false)
  })

  test("returns false when below threshold", () => {
    expect(
      shouldProactivelyCompact({ usedTokens: 100_000, maxTokens: 200_000 }),
    ).toBe(false)
  })

  test("returns true at the threshold boundary", () => {
    const threshold = getAutoCompactThreshold(200_000)
    expect(
      shouldProactivelyCompact({ usedTokens: threshold, maxTokens: 200_000 }),
    ).toBe(true)
  })

  test("returns true above threshold", () => {
    expect(
      shouldProactivelyCompact({ usedTokens: 180_000, maxTokens: 200_000 }),
    ).toBe(true)
  })

  test("1M window: 200k used is well below threshold (regression for SDK#238)", () => {
    expect(
      shouldProactivelyCompact({ usedTokens: 200_000, maxTokens: 1_000_000 }),
    ).toBe(false)
  })

  test("1M window: fires at correct upstream threshold", () => {
    const threshold = getAutoCompactThreshold(1_000_000)
    expect(
      shouldProactivelyCompact({ usedTokens: threshold, maxTokens: 1_000_000 }),
    ).toBe(true)
    expect(
      shouldProactivelyCompact({ usedTokens: threshold - 1, maxTokens: 1_000_000 }),
    ).toBe(false)
  })

  test("returns false when maxTokens missing or zero", () => {
    expect(shouldProactivelyCompact({ usedTokens: 180_000, maxTokens: 0 })).toBe(false)
    expect(shouldProactivelyCompact({ usedTokens: 180_000 } as never)).toBe(false)
  })

  test("returns false when usedTokens missing or zero", () => {
    expect(shouldProactivelyCompact({ usedTokens: 0, maxTokens: 200_000 })).toBe(false)
  })
})

describe("getLatestContextWindowUsage", () => {
  test("returns null on empty transcript", () => {
    expect(getLatestContextWindowUsage([])).toBe(null)
  })

  test("returns the latest context_window_updated usage", () => {
    const messages = [
      usageEntry(50_000, 200_000, 1),
      usageEntry(120_000, 200_000, 2),
      usageEntry(180_000, 200_000, 3),
    ]
    expect(getLatestContextWindowUsage(messages)?.usedTokens).toBe(180_000)
  })

  test("returns null when a more recent compact_boundary precedes any usage", () => {
    const messages = [
      usageEntry(180_000, 200_000, 1),
      compactBoundary(2),
    ]
    expect(getLatestContextWindowUsage(messages)).toBe(null)
  })

  test("returns usage that landed AFTER a compact_boundary", () => {
    const messages = [
      usageEntry(180_000, 200_000, 1),
      compactBoundary(2),
      usageEntry(40_000, 200_000, 3),
    ]
    expect(getLatestContextWindowUsage(messages)?.usedTokens).toBe(40_000)
  })
})

describe("scanLatestContextWindowUsage", () => {
  test("reports found:false on an empty window", () => {
    expect(scanLatestContextWindowUsage([])).toEqual({ found: false })
  })

  test("reports found:false when the window holds neither marker", () => {
    const messages = [
      { _id: "a-1", createdAt: 1, kind: "assistant_text", text: "hi" },
      { _id: "a-2", createdAt: 2, kind: "assistant_text", text: "there" },
    ] as TranscriptEntry[]
    expect(scanLatestContextWindowUsage(messages)).toEqual({ found: false })
  })

  test("reports found:true with the usage of the newest context_window_updated", () => {
    const messages = [
      usageEntry(50_000, 200_000, 1),
      usageEntry(180_000, 200_000, 2),
    ]
    const scan = scanLatestContextWindowUsage(messages)
    expect(scan.found).toBe(true)
    expect(scan.found ? scan.usage : undefined).toBe(
      (messages[1] as Extract<TranscriptEntry, { kind: "context_window_updated" }>).usage,
    )
  })

  test("reports found:true with a null usage for a newer compact_boundary", () => {
    const messages = [
      usageEntry(180_000, 200_000, 1),
      compactBoundary(2),
    ]
    expect(scanLatestContextWindowUsage(messages)).toEqual({ found: true, usage: null })
  })

  test("regression: a newer context_cleared reports a null usage so a cleared chat never proactively compacts", () => {
    const messages = [
      usageEntry(950_000, 1_000_000, 1),
      { _id: "cc-2", createdAt: 2, kind: "context_cleared" } as TranscriptEntry,
    ]
    expect(scanLatestContextWindowUsage(messages)).toEqual({ found: true, usage: null })
  })

  test("getLatestContextWindowUsage flattens both null shapes identically", () => {
    expect(getLatestContextWindowUsage([])).toBe(null)
    expect(getLatestContextWindowUsage([compactBoundary(1)])).toBe(null)
    expect(
      getLatestContextWindowUsage([usageEntry(180_000, 200_000, 1)])?.usedTokens,
    ).toBe(180_000)
  })
})

describe("upstream constant pins", () => {
  test("MAX_OUTPUT_TOKENS_FOR_SUMMARY matches upstream", () => {
    expect(MAX_OUTPUT_TOKENS_FOR_SUMMARY).toBe(20_000)
  })

  test("AUTOCOMPACT_BUFFER_TOKENS matches upstream", () => {
    expect(AUTOCOMPACT_BUFFER_TOKENS).toBe(13_000)
  })

  test("MAX_CONSECUTIVE_AUTOCOMPACT_FAILURES matches upstream", () => {
    expect(MAX_CONSECUTIVE_AUTOCOMPACT_FAILURES).toBe(3)
  })
})

describe("cache tokens do not drive the trigger", () => {
  test("huge cachedInputTokens with low usedTokens does NOT trigger", () => {
    const usage = {
      usedTokens: 10_000,
      maxTokens: 200_000,
      cachedInputTokens: 950_000,
      compactsAutomatically: false,
    }
    expect(shouldProactivelyCompact(usage)).toBe(false)
  })

  test("usedTokens above threshold triggers regardless of cache size", () => {
    const usage = {
      usedTokens: 180_000,
      maxTokens: 200_000,
      cachedInputTokens: 0,
      compactsAutomatically: false,
    }
    expect(shouldProactivelyCompact(usage)).toBe(true)
  })
})
