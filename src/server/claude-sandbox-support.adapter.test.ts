import { describe, expect, test } from "vite-plus/test"
import { claudeSandboxSupported } from "#server/claude-sandbox-support.adapter.ts"

function installed(...commands: string[]) {
  return (command: string) => (commands.includes(command) ? `/usr/bin/${command}` : null)
}

describe("claudeSandboxSupported", () => {
  test("Linux with bubblewrap but no socat has no usable sandbox, because the Claude SDK refuses to start without socat", () => {
    expect(claudeSandboxSupported("linux", installed("bwrap"))).toBe(false)
  })

  test("Linux with bubblewrap and socat has a usable sandbox", () => {
    expect(claudeSandboxSupported("linux", installed("bwrap", "socat"))).toBe(true)
  })
})
