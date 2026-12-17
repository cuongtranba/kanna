import { describe, test, expect } from "vite-plus/test"
import type { HarnessEvent } from "#server/harness-types.ts"
import type { TranscriptEntry } from "#shared/types.ts"

function exhaustiveSwitch(ev: HarnessEvent): string {
  switch (ev.type) {
    case "transcript":    return `transcript:${ev.entry.kind}`
    case "session_token": return `token:${ev.sessionToken}`
    case "rate_limit":    return `rl:${ev.rateLimit.resetAt}`
    case "live":          return `live:${ev.block.kind}`
    case "prompt_delivered": return `delivered:${ev.promptId}`
    case "cli_capabilities": return `capabilities:${ev.capabilities.join(",")}`
    default: {
      const _never: never = ev
      void _never
      return "never"
    }
  }
}

describe("HarnessEvent discriminated union", () => {
  test("exhaustiveSwitch covers every variant without guards", () => {
    const entry = { kind: "result", isError: false } as unknown as TranscriptEntry
    expect(exhaustiveSwitch({ type: "transcript", entry })).toBe("transcript:result")
    expect(exhaustiveSwitch({ type: "session_token", sessionToken: "s" })).toBe("token:s")
    expect(exhaustiveSwitch({ type: "rate_limit", rateLimit: { resetAt: 1, tz: "UTC" } })).toBe("rl:1")
    expect(exhaustiveSwitch({ type: "live", block: { kind: "text", text: "t" } })).toBe("live:text")
    expect(exhaustiveSwitch({ type: "prompt_delivered", promptId: "p" })).toBe("delivered:p")
    expect(exhaustiveSwitch({ type: "cli_capabilities", capabilities: ["a", "b"] })).toBe("capabilities:a,b")
  })
})
