import { expect, test } from "vite-plus/test"
import { createChildProcessTracker, type ChildProcessUsage } from "#server/process-vitals.ts"

const ROOT_PID = 100
const EARLIER = "Thu Dec 24 09:00:00 2026"
const LATER = "Thu Dec 24 11:00:00 2026"

const PS_OUTPUT = [
  `    1     0   9000 ${EARLIER} /sbin/launchd`,
  `  100     1 500000 ${EARLIER} /usr/local/bin/bun`,
  `  200   100 400000 ${EARLIER} /Users/me/.local/bin/claude`,
  `  201   200 100000 ${EARLIER} node`,
  `  202   200  50000 ${EARLIER} /Applications/Claude.app/Contents/Frameworks/Claude Helper.app/Contents/MacOS/Claude Helper`,
  `  300   100  40000 ${EARLIER} nats-server`,
  `  400   100   2000 ${EARLIER} bash`,
  `  401   400   3000 ${EARLIER} node`,
  `  900     1 700000 ${EARLIER} /usr/bin/claude`,
  `  901   900  30000 ${EARLIER} node`,
].join("\n")

function byKind(usages: ChildProcessUsage[]): Record<string, ChildProcessUsage> {
  return Object.fromEntries(usages.map((usage) => [usage.kind, usage]))
}

test("attributes each descendant to the kind Kanna launched and leaves out the root and unrelated processes", () => {
  const { children, leftovers } = createChildProcessTracker(ROOT_PID).read(PS_OUTPUT)
  const totals = byKind(children)

  expect(Object.keys(totals).sort()).toEqual(["claude", "nats-server", "shell"])
  expect(totals.claude).toEqual({ kind: "claude", rssBytes: (400_000 + 100_000 + 50_000) * 1024, count: 3 })
  expect(totals["nats-server"]).toEqual({ kind: "nats-server", rssBytes: 40_000 * 1024, count: 1 })
  expect(totals.shell).toEqual({ kind: "shell", rssBytes: 5_000 * 1024, count: 2 })
  expect(leftovers).toEqual([])
})

test("leaves out the processes the sampler itself launched", () => {
  const totals = byKind(createChildProcessTracker(ROOT_PID).read(PS_OUTPUT, new Set([400])).children)

  expect(totals.shell).toBeUndefined()
  expect(totals.claude?.count).toBe(3)
})

test("reports what an agent left running, but not a terminal's processes or a reused pid", () => {
  const tracker = createChildProcessTracker(ROOT_PID)
  tracker.read(PS_OUTPUT)

  const { children, leftovers } = tracker.read([
    `  100     1 500000 ${EARLIER} /usr/local/bin/bun`,
    `  201     1 900000 ${EARLIER} node`,
    `  202     1  50000 ${LATER} /usr/bin/vim`,
    `  401     1   3000 ${EARLIER} node`,
    `  901     1  30000 ${EARLIER} node`,
  ].join("\n"))

  expect(children).toEqual([])
  expect(leftovers).toEqual([{ pid: 201, startedAtMs: Date.parse(EARLIER), command: "node", memoryBytes: 900_000 * 1024 }])
})
