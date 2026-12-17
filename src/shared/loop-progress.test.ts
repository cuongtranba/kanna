import { describe, expect, test } from "vite-plus/test"
import { buildLoopProgress, deriveChunkLabel, parseChunkMarker, readLoopTaskWorkspace } from "#shared/loop-progress.ts"
import type { NativeTaskRecord } from "#shared/chat-tasks/read-model.ts"
import type { SubagentRunSnapshot } from "#shared/types.ts"

function run(overrides: Partial<SubagentRunSnapshot>): SubagentRunSnapshot {
  return {
    runId: "run-1",
    chatId: "c1",
    subagentId: "sa-1",
    subagentName: "subagent-general",
    label: null,
    provider: "claude",
    model: "claude-sonnet-4-6",
    status: "running",
    parentUserMessageId: "m1",
    parentRunId: null,
    depth: 0,
    startedAt: 1_000,
    finishedAt: null,
    finalText: null,
    error: null,
    usage: null,
    entries: [],
    entriesDropped: 0,
    pendingTool: null,
    ...overrides,
  }
}

describe("deriveChunkLabel", () => {
  test("first non-blank line, trimmed", () => {
    expect(deriveChunkLabel("\n\n  Migrate useKannaState.ts  \nmore detail")).toBe(
      "Migrate useKannaState.ts",
    )
  })

  test("strips a single leading markdown marker", () => {
    expect(deriveChunkLabel("- Fix Dockerfiles for Berry")).toBe("Fix Dockerfiles for Berry")
    expect(deriveChunkLabel("## Build + start full stack")).toBe("Build + start full stack")
    expect(deriveChunkLabel("3. Verify service health")).toBe("Verify service health")
    expect(deriveChunkLabel("> quoted chunk")).toBe("quoted chunk")
  })

  test("does not mistake mid-line content for a marker", () => {
    expect(deriveChunkLabel("3D rendering pipeline")).toBe("3D rendering pipeline")
  })

  test("caps overlong labels with an ellipsis", () => {
    const long = "x".repeat(200)
    const label = deriveChunkLabel(long)
    expect(label.length).toBe(80)
    expect(label.endsWith("…")).toBe(true)
  })

  test("empty prompt → empty string", () => {
    expect(deriveChunkLabel("   \n  ")).toBe("")
  })

  test("prefers the [chunk: …] marker over the boilerplate that follows it", () => {
    const prompt =
      "[chunk: Wire session tabs to the store] Do the next chunk in PROGRESS-session-tabs.md."
      + " All work happens in /home/cuong/repo/kanna."
    expect(deriveChunkLabel(prompt)).toBe("Wire session tabs to the store")
  })
})

describe("parseChunkMarker", () => {
  test("reads the marker body, case-insensitively", () => {
    expect(parseChunkMarker("[chunk: Migrate ChatPage] rest")).toBe("Migrate ChatPage")
    expect(parseChunkMarker("  [CHUNK:  Trim spaces  ] rest")).toBe("Trim spaces")
  })

  test("rejects an unsubstituted placeholder so template noise never reaches the UI", () => {
    expect(parseChunkMarker("[chunk: <one-line summary of the Next chunk you just read>] rest"))
      .toBeNull()
  })

  test("null when absent, empty, or not at the head of the prompt", () => {
    expect(parseChunkMarker("Do the next chunk in PROGRESS.md.")).toBeNull()
    expect(parseChunkMarker("[chunk:   ] rest")).toBeNull()
    expect(parseChunkMarker("Prefix [chunk: too late] rest")).toBeNull()
  })

  test("caps an overlong marker body", () => {
    const label = parseChunkMarker(`[chunk: ${"x".repeat(200)}] rest`)
    expect(label?.length).toBe(80)
    expect(label?.endsWith("…")).toBe(true)
  })
})

function task(overrides: Partial<NativeTaskRecord>): NativeTaskRecord {
  return {
    nativeId: "1",
    subject: "A task",
    description: null,
    activeForm: null,
    status: "pending",
    owner: null,
    blocks: [],
    blockedBy: [],
    metadata: {},
    availability: "live",
    lastRunId: null,
    createdAt: 1_000,
    updatedAt: 1_000,
    completedAt: null,
    ...overrides,
  }
}

const BASE = { chatId: "c1", rateLimit: null, legacyUnfinished: 0 } as const

describe("buildLoopProgress", () => {
  test("each native task becomes a row with its status, and completed/total are counted", () => {
    const snapshot = buildLoopProgress({
      ...BASE,
      armed: true,
      loopArmedAt: 0,
      runs: [],
      tasks: [
        task({ nativeId: "1", subject: "one", status: "completed", completedAt: 20 }),
        task({ nativeId: "2", subject: "two", status: "in_progress" }),
        task({ nativeId: "3", subject: "three", status: "pending" }),
      ],
    })
    expect(snapshot.rows.map((r) => [r.runId, r.status, r.label])).toEqual([
      ["task:1", "done", "one"],
      ["task:2", "running", "two"],
      ["task:3", "pending", "three"],
    ])
    expect([snapshot.completed, snapshot.total]).toEqual([1, 3])
  })

  test("a pending task blocked by an unfinished task renders as blocked", () => {
    const rows = buildLoopProgress({
      ...BASE,
      armed: true,
      loopArmedAt: 0,
      runs: [],
      tasks: [
        task({ nativeId: "1", subject: "dep", status: "pending" }),
        task({ nativeId: "2", subject: "waits", status: "pending", blockedBy: ["1"] }),
      ],
    }).rows
    expect(rows.map((r) => [r.runId, r.status])).toEqual([
      ["task:1", "pending"],
      ["task:2", "blocked"],
    ])
  })

  test("a task the last native read no longer returned is shown as missing, not as done", () => {
    const rows = buildLoopProgress({
      ...BASE,
      armed: false,
      loopArmedAt: null,
      runs: [],
      tasks: [task({ nativeId: "5", subject: "gone", status: "in_progress", availability: "missing" })],
    }).rows
    expect(rows.map((r) => [r.status, r.label])).toEqual([["missing", "gone (not in the last native task list)"]])
  })

  test("an in-progress task shows its activeForm when set", () => {
    const rows = buildLoopProgress({
      ...BASE,
      armed: true,
      loopArmedAt: 0,
      runs: [],
      tasks: [task({ subject: "Wire the store", activeForm: "Wiring the store", status: "in_progress" })],
    }).rows
    expect(rows[0]?.label).toBe("Wiring the store")
  })

  test("an errored run that owns no task is shown when armed, and a run that owns one is not duplicated", () => {
    const rows = buildLoopProgress({
      ...BASE,
      armed: true,
      loopArmedAt: 100,
      runs: [
        run({ runId: "boom", status: "failed", label: "chunk two", startedAt: 200 }),
        run({ runId: "owner", status: "failed", startedAt: 300 }),
      ],
      tasks: [task({ nativeId: "1", subject: "one", status: "in_progress", owner: "owner" })],
    }).rows
    expect(rows.map((r) => [r.runId, r.status])).toEqual([
      ["task:1", "running"],
      ["boom", "failed"],
    ])
  })

  test("errored runs are ignored when the loop is not armed", () => {
    const rows = buildLoopProgress({
      ...BASE,
      armed: false,
      loopArmedAt: null,
      runs: [run({ runId: "boom", status: "failed", startedAt: 200 })],
      tasks: [task({ nativeId: "1", subject: "one", status: "pending" })],
    }).rows
    expect(rows.map((r) => r.runId)).toEqual(["task:1"])
  })

  test("passes rate-limit and the retired-task count through", () => {
    const snapshot = buildLoopProgress({
      chatId: "c1",
      armed: false,
      loopArmedAt: null,
      rateLimit: { scheduleId: "s1", resetAt: 123, tz: "Asia/Saigon", scheduled: false },
      runs: [],
      tasks: [],
      legacyUnfinished: 4,
    })
    expect([snapshot.armed, snapshot.rows, snapshot.rateLimit?.scheduleId, snapshot.legacyUnfinished]).toEqual([false, [], "s1", 4])
  })
})

describe("readLoopTaskWorkspace", () => {
  test("reads the worktree and branch lines a parallel loop task carries in its description", () => {
    expect(readLoopTaskWorkspace("Split the store\nworktree: /wt/store\nBranch: loop/store")).toEqual({
      worktree: "/wt/store",
      branch: "loop/store",
    })
    expect(readLoopTaskWorkspace(null)).toEqual({ worktree: null, branch: null })
  })
})
