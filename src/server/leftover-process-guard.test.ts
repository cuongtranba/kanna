import { expect, test } from "vite-plus/test"
import { createLeftoverProcessGuard, type StopSignal } from "#server/leftover-process-guard.ts"
import type { LeftoverProcess } from "#server/process-vitals.ts"

function leftover(pid: number, memoryBytes: number): LeftoverProcess {
  return { pid, startedAtMs: 1, command: "bun", memoryBytes }
}

function guardWithLimit(limitBytes: number) {
  const stopped: Array<{ pid: number; signal: StopSignal }> = []
  const check = createLeftoverProcessGuard({ limitBytes, stop: ({ pid }, signal) => stopped.push({ pid, signal }) })
  return { check, stopped }
}

test("stops the largest leftovers, and only as many as bring the rest under the limit", () => {
  const { check, stopped } = guardWithLimit(100)

  check([leftover(1, 40), leftover(2, 60)])
  expect(stopped).toEqual([])

  check([leftover(1, 40), leftover(2, 60), leftover(3, 90)])
  expect(stopped).toEqual([{ pid: 3, signal: "SIGTERM" }])
})

test("kills a leftover that is still running after it was asked to stop", () => {
  const { check, stopped } = guardWithLimit(100)

  check([leftover(1, 150)])
  check([leftover(1, 160)])

  expect(stopped).toEqual([{ pid: 1, signal: "SIGTERM" }, { pid: 1, signal: "SIGKILL" }])
})

test("a limit of zero turns the guard off", () => {
  const { check, stopped } = guardWithLimit(0)

  check([leftover(1, 150)])

  expect(stopped).toEqual([])
})
