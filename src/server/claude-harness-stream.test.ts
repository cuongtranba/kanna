import { describe, expect, test } from "vite-plus/test"
import { createClaudeHarnessStream } from "#server/claude-harness-stream.ts"
import type { ClaudeRawSdkMessage } from "#server/claude-message-normalizer.ts"
import type { HarnessEvent } from "#server/harness-types.ts"
import type { ModelPrice } from "#shared/token-pricing.ts"

function fakeQuery(messages: unknown[]): AsyncGenerator<ClaudeRawSdkMessage> {
  return (async function* () {
    for (const m of messages) yield m as ClaudeRawSdkMessage
  })()
}

async function collect(
  messages: unknown[],
  configuredContextWindow?: number,
  turnPrice?: ModelPrice | null,
  costBaselineUsd?: number,
): Promise<HarnessEvent[]> {
  const events: HarnessEvent[] = []
  for await (const ev of createClaudeHarnessStream(
    fakeQuery(messages),
    { contextWindow: configuredContextWindow, turnPrice, costBaselineUsd },
  )) {
    events.push(ev)
  }
  return events
}

async function resultCostsForRunningTotals(runningTotals: number[], costBaselineUsd?: number) {
  const messages = runningTotals.map((total, i) => ({
    type: "result",
    subtype: "success",
    session_id: "sess-running-total",
    is_error: false,
    duration_ms: 100,
    total_cost_usd: total,
    uuid: `r-${i}`,
  }))
  const events = await collect(messages, undefined, undefined, costBaselineUsd)
  return events.flatMap((e) =>
    e.type === "transcript" && e.entry?.kind === "result"
      ? [{ costUsd: e.entry.costUsd, cumulativeCostUsd: e.entry.cumulativeCostUsd }]
      : [],
  )
}

describe("createClaudeHarnessStream", () => {
  test("empty stream yields nothing", async () => {
    const events = await collect([])
    expect(events).toHaveLength(0)
  })

  test("a replayed user message is reported as a delivered prompt and never becomes a transcript entry", async () => {
    const events = await collect([
      {
        type: "user",
        isReplay: true,
        uuid: "0b5f4f0e-0000-4000-8000-000000000001",
        session_id: "sess-abc",
        message: { role: "user", content: "<peer-chat-message>hi</peer-chat-message>" },
      },
    ])
    expect(events).toEqual([{ type: "prompt_delivered", promptId: "0b5f4f0e-0000-4000-8000-000000000001" }])
  })

  test("session_token event emitted when sdkMessage.session_id is present", async () => {
    const events = await collect([
      {
        type: "assistant",
        session_id: "sess-abc",
        message: { id: "m1", role: "assistant", content: [] },
      },
    ])
    const tokens = events.filter((e) => e.type === "session_token")
    expect(tokens).toHaveLength(1)
    expect(tokens[0]).toEqual({ type: "session_token", sessionToken: "sess-abc" })
  })

  test("no session_token event when session_id is absent", async () => {
    const events = await collect([
      {
        type: "result",
        subtype: "success",
        is_error: false,
        duration_ms: 0,
        uuid: "r1",
      },
    ])
    const tokens = events.filter((e) => e.type === "session_token")
    expect(tokens).toHaveLength(0)
  })

  test("rate_limit_event with resetsAt produces rate_limit HarnessEvent", async () => {
    const resetAt = 1_748_800_000
    const events = await collect([
      {
        type: "rate_limit_event",
        session_id: "sess-rl",
        rate_limit_info: { status: "rejected", resetsAt: resetAt },
      },
    ])
    const rateLimits = events.filter((e) => e.type === "rate_limit")
    expect(rateLimits).toHaveLength(1)
    const ev = rateLimits[0]
    expect(ev.type).toBe("rate_limit")
    expect(ev.rateLimit?.resetAt).toBe(resetAt * 1000)
  })

  test("assistant message emits context_window_updated transcript entry", async () => {
    const events = await collect([
      {
        type: "assistant",
        session_id: "sess-1",
        message: { id: "m1", role: "assistant", content: [{ type: "text", text: "hello" }] },
        usage: { input_tokens: 100, output_tokens: 30 },
      },
    ])
    const cwUpdated = events.filter(
      (e) => e.type === "transcript" && e.entry?.kind === "context_window_updated",
    )
    expect(cwUpdated.length).toBeGreaterThanOrEqual(1)
  })

  test("reads assistant usage from the real SDK shape, nested under message", async () => {
    const events = await collect([
      {
        type: "assistant",
        session_id: "sess-nested",
        message: {
          id: "m1",
          role: "assistant",
          content: [{ type: "text", text: "hello" }],
          usage: { input_tokens: 10, cache_read_input_tokens: 40335, output_tokens: 6 },
        },
      },
    ])
    const cwUpdated = events.filter(
      (e) => e.type === "transcript" && e.entry?.kind === "context_window_updated",
    )
    expect(cwUpdated).toHaveLength(1)
    expect((cwUpdated[0] as { entry: { usage: { usedTokens: number } } }).entry.usage.usedTokens).toBe(40351)
  })

  test("result message produces enriched result entry with usage", async () => {
    const events = await collect([
      {
        type: "assistant",
        session_id: "sess-u",
        message: { id: "m1", role: "assistant", content: [] },
        usage: { input_tokens: 50, output_tokens: 20 },
      },
      {
        type: "result",
        subtype: "success",
        session_id: "sess-u",
        is_error: false,
        duration_ms: 300,
        usage: { input_tokens: 50, output_tokens: 20 },
        uuid: "r1",
      },
    ])
    const resultEntries = events.flatMap((e) =>
      e.type === "transcript" && e.entry?.kind === "result" ? [e.entry] : [],
    )
    expect(resultEntries).toHaveLength(1)
    expect(resultEntries[0].usage).toBeDefined()
  })

  test("api_error in turn scrubs result body (no duplicate text)", async () => {
    const errorText = "You've hit your limit"
    const events = await collect([
      {
        type: "assistant",
        session_id: "sess-ae",
        uuid: "msg-err",
        isApiErrorMessage: true,
        message: {
          model: "<synthetic>",
          content: [{ type: "text", text: errorText }],
        },
      },
      {
        type: "result",
        subtype: "error",
        session_id: "sess-ae",
        is_error: true,
        result: errorText,
        duration_ms: 1000,
        uuid: "r-ae",
      },
    ])
    const apiErrorEntries = events.flatMap((e) =>
      e.type === "transcript" && e.entry?.kind === "api_error" ? [e.entry] : [],
    )
    const resultEntries = events.flatMap((e) =>
      e.type === "transcript" && e.entry?.kind === "result" ? [e.entry] : [],
    )
    expect(apiErrorEntries).toHaveLength(1)
    expect(resultEntries).toHaveLength(1)
    expect(resultEntries[0].result).toBe("")
  })

  test("normalizeClaudeStreamMessage entries are yielded as transcript events", async () => {
    const events = await collect([
      {
        type: "result",
        subtype: "success",
        session_id: "sess-norm",
        is_error: false,
        result: "done",
        duration_ms: 50,
        uuid: "r-norm",
      },
    ])
    const transcriptEntries = events.filter((e) => e.type === "transcript")
    expect(transcriptEntries.length).toBeGreaterThanOrEqual(1)
  })

  test("result with total_cost_usd attaches costUsd to result entry", async () => {
    const events = await collect([
      {
        type: "result",
        subtype: "success",
        session_id: "sess-cost",
        is_error: false,
        duration_ms: 100,
        total_cost_usd: 0.0042,
        uuid: "r-cost",
      },
    ])
    const resultEntries = events.flatMap((e) =>
      e.type === "transcript" && e.entry?.kind === "result" ? [e.entry] : [],
    )
    expect(resultEntries).toHaveLength(1)
    expect(resultEntries[0].costUsd).toBe(0.0042)
  })

  test("each result reports only its own turn's cost, not the SDK running total (double-count regression)", async () => {
    const costs = await resultCostsForRunningTotals([0.01, 0.025, 0.04])
    expect(costs.map((c) => c.costUsd)).toEqual([0.01, 0.015, 0.015].map((v) => expect.closeTo(v, 10)))
  })

  test("a resumed session subtracts the stored running-total baseline", async () => {
    const costs = await resultCostsForRunningTotals([0.55, 0.6], 0.5)
    expect(costs.map((c) => c.costUsd)).toEqual([0.05, 0.05].map((v) => expect.closeTo(v, 10)))
  })

  test("a running total below the baseline is treated as a reset", async () => {
    const costs = await resultCostsForRunningTotals([0.02], 0.5)
    expect(costs[0]?.costUsd).toBeCloseTo(0.02, 10)
  })

  test("the first turn after a cleared context is charged its whole running total, even above the old one", async () => {
    const result = (uuid: string, total: number) => ({
      type: "result",
      subtype: "success",
      session_id: "sess-cleared",
      is_error: false,
      duration_ms: 100,
      total_cost_usd: total,
      uuid,
    })
    const events = await collect([
      result("r-before", 0.5),
      { type: "system", subtype: "context_cleared", session_id: "sess-cleared", uuid: "cleared" },
      result("r-after", 0.75),
    ])
    const costs = events.flatMap((e) => e.type === "transcript" && e.entry?.kind === "result" ? [e.entry.costUsd] : [])
    expect(costs).toEqual([0.5, 0.75])
  })

  test("result entries carry the raw SDK running total", async () => {
    const costs = await resultCostsForRunningTotals([0.01, 0.025])
    expect(costs.map((c) => c.cumulativeCostUsd)).toEqual([0.01, 0.025])
  })

  test("turn price used when total_cost_usd absent", async () => {
    const price: ModelPrice = { inputPerMTok: 3, outputPerMTok: 15, cachedInputPerMTok: 0.3 }
    const events = await collect(
      [
        {
          type: "assistant",
          session_id: "sess-price",
          message: { id: "m1", role: "assistant", content: [] },
          usage: { input_tokens: 1000, output_tokens: 100 },
        },
        {
          type: "result",
          subtype: "success",
          session_id: "sess-price",
          is_error: false,
          duration_ms: 100,
          usage: { input_tokens: 1000, output_tokens: 100 },
          uuid: "r-price",
        },
      ],
      undefined,
      price,
    )
    const resultEntries = events.flatMap((e) =>
      e.type === "transcript" && e.entry?.kind === "result" ? [e.entry] : [],
    )
    expect(resultEntries).toHaveLength(1)
    expect(typeof resultEntries[0].costUsd).toBe("number")
    expect((resultEntries[0].costUsd as number)).toBeGreaterThan(0)
  })

  test("an SDK cost guessed for an unpriced model is not reported as the turn's cost", async () => {
    const events = await collect([
      {
        type: "result",
        subtype: "success",
        session_id: "sess-unpriced",
        is_error: false,
        duration_ms: 100,
        total_cost_usd: 0.0472,
        modelUsage: { "qwen3.6:35b-a3b-coding": { costUSD: 0.0472, costBasis: "unknown", contextWindow: 65536 } },
        uuid: "r-unpriced",
      },
    ])
    const resultEntries = events.flatMap((e) =>
      e.type === "transcript" && e.entry?.kind === "result" ? [e.entry] : [],
    )
    expect(resultEntries).toHaveLength(1)
    expect(resultEntries[0].costUsd).toBeUndefined()
  })

  test("an unpriced model falls back to the turn price resolver", async () => {
    const price: ModelPrice = { inputPerMTok: 3, outputPerMTok: 15, cachedInputPerMTok: 0.3 }
    const events = await collect(
      [
        {
          type: "assistant",
          session_id: "sess-unpriced-or",
          message: { id: "m-or", role: "assistant", content: [] },
          usage: { input_tokens: 1000, output_tokens: 100 },
        },
        {
          type: "result",
          subtype: "success",
          session_id: "sess-unpriced-or",
          is_error: false,
          duration_ms: 100,
          total_cost_usd: 9.99,
          usage: { input_tokens: 1000, output_tokens: 100 },
          modelUsage: { "moonshotai/kimi-k2.5": { costUSD: 9.99, costBasis: "unknown" } },
          uuid: "r-unpriced-or",
        },
      ],
      undefined,
      price,
    )
    const resultEntries = events.flatMap((e) =>
      e.type === "transcript" && e.entry?.kind === "result" ? [e.entry] : [],
    )
    expect(resultEntries[0].costUsd).toBeCloseTo(0.0045, 10)
  })

  test("duplicate assistant usage id is not double-counted", async () => {
    const events = await collect([
      {
        type: "assistant",
        session_id: "sess-dup",
        message: { id: "dup-id", role: "assistant", content: [] },
        usage: { input_tokens: 10, output_tokens: 5 },
      },
      {
        type: "assistant",
        session_id: "sess-dup",
        message: { id: "dup-id", role: "assistant", content: [] },
        usage: { input_tokens: 10, output_tokens: 5 },
      },
    ])
    const cwUpdated = events.filter(
      (e) => e.type === "transcript" && e.entry?.kind === "context_window_updated",
    )
    expect(cwUpdated).toHaveLength(1)
  })

  test("configuredContextWindow floors the context window from SDK", async () => {
    const events = await collect(
      [
        {
          type: "assistant",
          session_id: "sess-1m",
          message: { id: "m1", role: "assistant", content: [] },
          usage: { input_tokens: 100, output_tokens: 50 },
        },
        {
          type: "result",
          subtype: "success",
          session_id: "sess-1m",
          is_error: false,
          duration_ms: 100,
          usage: { input_tokens: 100, output_tokens: 50 },
          modelUsage: { "claude-sonnet-4-6": { contextWindow: 200_000 } },
          uuid: "r-1m",
        },
      ],
      1_000_000,
    )
    const cwUpdated = events.flatMap((e) =>
      e.type === "transcript" && e.entry?.kind === "context_window_updated" ? [e.entry] : [],
    )
    const lastSnapshot = cwUpdated[cwUpdated.length - 1]
    expect(lastSnapshot).toBeDefined()
    expect(lastSnapshot.usage.maxTokens).toBeGreaterThanOrEqual(1_000_000)
  })
})

describe("createClaudeHarnessStream cost attachment", () => {
  test("claude result cost is attached to the final-turn snapshot", async () => {
    const events = await collect([
      {
        type: "assistant",
        session_id: "sess-cost",
        message: { id: "m1", role: "assistant", content: [] },
        usage: { input_tokens: 100, output_tokens: 50 },
      },
      {
        type: "result",
        subtype: "success",
        session_id: "sess-cost",
        is_error: false,
        total_cost_usd: 0.0123,
        usage: { input_tokens: 100, output_tokens: 50 },
        duration_ms: 10,
        num_turns: 1,
        result: "ok",
      },
    ])

    const cwuEntries = events.flatMap((ev) =>
      ev.type === "transcript" && ev.entry.kind === "context_window_updated" ? [ev.entry] : [],
    )
    const lastCwu = cwuEntries.at(-1)
    expect(lastCwu).toBeDefined()
    expect(lastCwu!.usage.costUsd).toBeCloseTo(0.0123, 6)
  })

  test("openrouter turn gets computed cost from a price resolver", async () => {
    const price: ModelPrice = { inputPerMTok: 3, outputPerMTok: 15 }
    const events = await collect(
      [
        {
          type: "assistant",
          session_id: "sess-or",
          message: { id: "m1", role: "assistant", content: [] },
          usage: { input_tokens: 1_000_000, output_tokens: 0 },
        },
        {
          type: "result",
          subtype: "success",
          session_id: "sess-or",
          is_error: false,
          usage: { input_tokens: 1_000_000, output_tokens: 0 },
          duration_ms: 10,
          num_turns: 1,
          result: "ok",
        },
      ],
      undefined,
      price,
    )

    const cwuEntries = events.flatMap((ev) =>
      ev.type === "transcript" && ev.entry.kind === "context_window_updated" ? [ev.entry] : [],
    )
    const lastCwu = cwuEntries.at(-1)
    expect(lastCwu).toBeDefined()
    expect(lastCwu!.usage.costUsd).toBeCloseTo(3, 6)
  })
})

describe("result entry usage + cost enrichment", () => {
  test("claude: result entry carries usage tokens and provider costUsd", async () => {
    const events = await collect([
      {
        type: "assistant",
        session_id: "sess-ru",
        message: { id: "m1", role: "assistant", content: [] },
        usage: { input_tokens: 200, output_tokens: 80 },
      },
      {
        type: "result",
        subtype: "success",
        session_id: "sess-ru",
        is_error: false,
        total_cost_usd: 0.02,
        usage: { input_tokens: 200, output_tokens: 80 },
        duration_ms: 100,
        num_turns: 1,
        result: "done",
      },
    ])

    const resultEntries = events.flatMap((ev) =>
      ev.type === "transcript" && ev.entry.kind === "result" ? [ev.entry] : [],
    )
    expect(resultEntries).toHaveLength(1)
    const resultEntry = resultEntries[0]
    expect(resultEntry.costUsd).toBeCloseTo(0.02, 6)
    expect(resultEntry.usage).toBeDefined()
    expect(resultEntry.usage?.outputTokens).toBe(80)
    expect(resultEntry.usage?.inputTokens).toBe(200)
  })

  test("openrouter: result entry carries computed cost and usage tokens from resolver", async () => {
    const price: ModelPrice = { inputPerMTok: 3, outputPerMTok: 15 }
    const events = await collect(
      [
        {
          type: "assistant",
          session_id: "sess-oru",
          message: { id: "m1", role: "assistant", content: [] },
          usage: { input_tokens: 1_000_000, output_tokens: 0 },
        },
        {
          type: "result",
          subtype: "success",
          session_id: "sess-oru",
          is_error: false,
          usage: { input_tokens: 1_000_000, output_tokens: 0 },
          duration_ms: 10,
          num_turns: 1,
          result: "ok",
        },
      ],
      undefined,
      price,
    )

    const resultEntries = events.flatMap((ev) =>
      ev.type === "transcript" && ev.entry.kind === "result" ? [ev.entry] : [],
    )
    expect(resultEntries).toHaveLength(1)
    const resultEntry = resultEntries[0]
    expect(resultEntry.costUsd).toBeCloseTo(3, 6)
    expect(resultEntry.usage).toBeDefined()
    expect(resultEntry.usage?.inputTokens).toBe(1_000_000)
    expect(resultEntry.usage?.outputTokens).toBeUndefined()
  })
})

function streamEvent(event: object, parentToolUseId: string | null = null) {
  return {
    type: "stream_event",
    session_id: "sess-live",
    parent_tool_use_id: parentToolUseId,
    uuid: "u",
    event,
  }
}

function liveBlocksOf(events: HarnessEvent[]) {
  return events.flatMap((e) => (e.type === "live" ? [e.block] : []))
}

describe("createClaudeHarnessStream live blocks", () => {
  test("text deltas accumulate into a growing text block", async () => {
    const events = await collect([
      streamEvent({ type: "content_block_start", index: 0, content_block: { type: "text", text: "" } }),
      streamEvent({ type: "content_block_delta", index: 0, delta: { type: "text_delta", text: "Hel" } }),
      streamEvent({ type: "content_block_delta", index: 0, delta: { type: "text_delta", text: "lo" } }),
    ])
    expect(liveBlocksOf(events)).toEqual([
      { kind: "text", text: "" },
      { kind: "text", text: "Hel" },
      { kind: "text", text: "Hello" },
    ])
  })

  test("thinking deltas accumulate and signature deltas are ignored", async () => {
    const events = await collect([
      streamEvent({ type: "content_block_start", index: 0, content_block: { type: "thinking", thinking: "" } }),
      streamEvent({ type: "content_block_delta", index: 0, delta: { type: "thinking_delta", thinking: "Let me" } }),
      streamEvent({ type: "content_block_delta", index: 0, delta: { type: "signature_delta", signature: "sig" } }),
      streamEvent({ type: "content_block_delta", index: 0, delta: { type: "thinking_delta", thinking: " think" } }),
    ])
    expect(liveBlocksOf(events).at(-1)).toEqual({ kind: "thinking", text: "Let me think" })
    expect(liveBlocksOf(events)).toHaveLength(3)
  })

  test("tool input reports its size and the target once a complete value has streamed", async () => {
    const events = await collect([
      streamEvent({ type: "content_block_start", index: 1, content_block: { type: "tool_use", id: "t1", name: "Write", input: {} } }),
      streamEvent({ type: "content_block_delta", index: 1, delta: { type: "input_json_delta", partial_json: "{\"file_path\": \"/src/a" } }),
      streamEvent({ type: "content_block_delta", index: 1, delta: { type: "input_json_delta", partial_json: ".ts\", \"content\": \"x" } }),
    ])
    const blocks = liveBlocksOf(events)
    expect(blocks[0]).toEqual({ kind: "tool_use", toolName: "Write", inputChars: 0 })
    expect(blocks[1]).toEqual({ kind: "tool_use", toolName: "Write", inputChars: 21 })
    expect(blocks[2]).toEqual({ kind: "tool_use", toolName: "Write", inputChars: 40, subject: "/src/a.ts" })
  })

  test("a block that outgrows the limit keeps its tail", async () => {
    const events = await collect([
      streamEvent({ type: "content_block_start", index: 0, content_block: { type: "text", text: "" } }),
      streamEvent({ type: "content_block_delta", index: 0, delta: { type: "text_delta", text: "a".repeat(40_000) } }),
      streamEvent({ type: "content_block_delta", index: 0, delta: { type: "text_delta", text: "END" } }),
    ])
    const last = liveBlocksOf(events).at(-1)
    expect(last?.kind === "text" && last.text.startsWith("…") && last.text.endsWith("END")).toBe(true)
    expect(last?.kind === "text" && last.text.length).toBeLessThan(32_100)
  })

  test("frames from a nested tool use produce no live block and never reach the transcript", async () => {
    const events = await collect([
      streamEvent({ type: "content_block_start", index: 0, content_block: { type: "text", text: "" } }, "toolu_parent"),
      streamEvent({ type: "content_block_delta", index: 0, delta: { type: "text_delta", text: "hidden" } }, "toolu_parent"),
    ])
    expect(liveBlocksOf(events)).toEqual([])
    expect(events.some((e) => e.type === "transcript")).toBe(false)
  })

  test("block types that are not shown live are ignored", async () => {
    const events = await collect([
      streamEvent({ type: "content_block_start", index: 0, content_block: { type: "redacted_thinking", data: "x" } }),
      streamEvent({ type: "content_block_delta", index: 0, delta: { type: "thinking_delta", thinking: "x" } }),
    ])
    expect(liveBlocksOf(events)).toEqual([])
  })

  test("stream_event and thinking_tokens messages yield no session_token while ordinary messages still do", async () => {
    const events = await collect([
      streamEvent({ type: "message_start" }),
      ...Array.from({ length: 50 }, (_, i) => ({ type: "system", subtype: "thinking_tokens", session_id: "sess-live", uuid: `t${i}` })),
      streamEvent({ type: "content_block_start", index: 0, content_block: { type: "text", text: "" } }),
    ])
    expect(events.filter((e) => e.type === "session_token")).toHaveLength(0)

    const ordinary = await collect([
      { type: "assistant", session_id: "sess-live", message: { id: "m1", role: "assistant", content: [{ type: "text", text: "hi" }] } },
      { type: "assistant", session_id: "sess-live", message: { id: "m2", role: "assistant", content: [{ type: "text", text: "again" }] } },
    ])
    expect(ordinary.filter((e) => e.type === "session_token")).toHaveLength(2)
  })
})

describe("auto-compact threshold", () => {
  const assistantWithUsage = {
    type: "assistant",
    session_id: "sess-ac",
    message: { id: "m-ac", role: "assistant", content: [{ type: "text", text: "hi" }] },
    usage: { input_tokens: 412_000, output_tokens: 10 },
  }
  const resultMessage = {
    type: "result",
    subtype: "success",
    session_id: "sess-ac",
    is_error: false,
    duration_ms: 1,
    uuid: "r-ac",
    modelUsage: { "claude-opus-5-5[1m]": { contextWindow: 1_000_000 } },
  }

  function thresholdsOf(events: HarnessEvent[]): (number | undefined)[] {
    return events.flatMap((e) =>
      e.type === "transcript" && e.entry?.kind === "context_window_updated"
        ? [e.entry.usage.autoCompactThreshold]
        : [],
    )
  }

  async function run(
    messages: (() => AsyncGenerator<ClaudeRawSdkMessage>),
    options: Parameters<typeof createClaudeHarnessStream>[1],
  ): Promise<HarnessEvent[]> {
    const events: HarnessEvent[] = []
    for await (const ev of createClaudeHarnessStream(messages(), options)) events.push(ev)
    return events
  }

  test("usage snapshots carry the threshold the CLI reports once the session starts", async () => {
    const reported = Promise.resolve(367_000)
    const events = await run(async function* () {
      yield { type: "system", subtype: "init", session_id: "sess-ac" } as ClaudeRawSdkMessage
      await reported
      yield assistantWithUsage as ClaudeRawSdkMessage
      yield resultMessage as ClaudeRawSdkMessage
    }, { contextWindow: 1_000_000, readAutoCompactThreshold: () => reported })

    expect(thresholdsOf(events)).toEqual([367_000, 367_000])
  })

  test("before the CLI answers, a configured window stands in, capped at the model's window", async () => {
    const messages = async function* () {
      yield assistantWithUsage as ClaudeRawSdkMessage
    }
    expect(thresholdsOf(await run(messages, { contextWindow: 1_000_000, autoCompactWindow: 600_000 }))).toEqual([600_000])
    expect(thresholdsOf(await run(messages, { contextWindow: 200_000, autoCompactWindow: 600_000 }))).toEqual([200_000])
  })

  test("auto with no reported threshold leaves the snapshot measured against the model window", async () => {
    const events = await run(async function* () {
      yield assistantWithUsage as ClaudeRawSdkMessage
    }, { contextWindow: 1_000_000, readAutoCompactThreshold: async () => { throw new Error("unsupported") } })

    expect(thresholdsOf(events)).toEqual([undefined])
  })
})

describe("CLI capabilities", () => {
  test("the init message hands its capabilities to the session, and an older CLI hands none", async () => {
    const capabilitiesOf = (events: HarnessEvent[]) =>
      events.flatMap((e) => (e.type === "cli_capabilities" ? [e.capabilities] : []))

    const current = await collect([{ type: "system", subtype: "init", session_id: "s", capabilities: ["ask_user_question_unanswered_v1"] }])
    const older = await collect([{ type: "system", subtype: "init", session_id: "s" }])

    expect(capabilitiesOf(current)).toEqual([["ask_user_question_unanswered_v1"]])
    expect(capabilitiesOf(older)).toEqual([[]])
  })
})
