import { describe, expect, test } from "vite-plus/test"
import { createBeaconShell, TIMEOUT_EXIT_CODE } from "#beacon/shell.adapter.ts"
import { waitFor } from "#server/test-helpers/wait-for.ts"

function collector() {
  const out: string[] = []
  const err: string[] = []
  return {
    out,
    err,
    sink: { stdout: (chunk: string) => out.push(chunk), stderr: (chunk: string) => err.push(chunk) },
  }
}

function isRunning(pid: number): boolean {
  try {
    process.kill(pid, 0)
    return true
  } catch {
    return false
  }
}

const LIMITS = { timeoutMs: 10_000, outputByteCap: 100_000 }

describe("beacon shell adapter", () => {
  test("exec returns the program output and exit code 0", async () => {
    const { out, sink } = collector()
    const code = await createBeaconShell("linux").exec({ cmd: "echo", cmdArgs: ["hello"] }, sink, LIMITS)
    expect(code).toBe(0)
    expect(out.join("")).toBe("hello\n")
  })

  test("exec reports a non-zero exit code", async () => {
    const { sink } = collector()
    const code = await createBeaconShell("linux").exec({ cmd: "sh", cmdArgs: ["-c", "exit 3"] }, sink, LIMITS)
    expect(code).toBe(3)
  })

  test("kills a command that outlives the timeout", async () => {
    const { out, sink } = collector()
    const code = await createBeaconShell("linux").exec(
      { cmd: "sh", cmdArgs: ["-c", "echo $$; exec sleep 30"] },
      sink,
      { timeoutMs: 1000, outputByteCap: 1000 },
    )
    expect(code).toBe(TIMEOUT_EXIT_CODE)
    const pid = Number(out.join(""))
    expect(pid).toBeGreaterThan(0)
    await waitFor(() => !isRunning(pid), 5000, "the timed-out command to die")
  })

  test("truncates output beyond the byte cap", async () => {
    const { out, err, sink } = collector()
    await createBeaconShell("linux").script("yes abcdefghij | head -c 5000", sink, {
      timeoutMs: 10_000,
      outputByteCap: 100,
    })
    expect(Buffer.byteLength(out.join(""))).toBe(100)
    expect(err.join("")).toContain("truncated")
  })

  test("script runs through the login shell", async () => {
    const { out, sink } = collector()
    const code = await createBeaconShell("linux").script("echo $((1+2))", sink, LIMITS)
    expect(code).toBe(0)
    expect(out.join("")).toBe("3\n")
  })
})
