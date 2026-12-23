import { describe, expect, test } from "vite-plus/test"
import type { StorageBackend } from "#server/storage/backend.ts"
import type { SnapshotFile } from "#server/events.ts"
import { createEmptyState } from "#server/events.ts"
import { EventStore } from "#server/event-store.ts"
import { REPLAYED_LOGS, storeLayoutFor } from "#server/event-logs.ts"
import { STORE_VERSION } from "#shared/types.ts"
import {
  buildSnapshotFile,
  calcShouldTruncateLogs,
  computeLegacyTranscriptStats,
  loadAndReplayLogs,
  loadSidebarOrder,
  loadSnapshotIntoState,
  migrateLegacyTranscripts,
  readSidebarOrderFromProjectsLog,
  truncateLogsAfterSnapshot,
  writeSidebarOrderFile,
  type LegacyTranscriptStats,
} from "#server/event-store-snapshot.ts"
import type { TranscriptEntry } from "#shared/types.ts"
import type { ChatAutomationEvent } from "#server/auto-continue/events.ts"
import { deriveCronJobs } from "#server/cron/read-model.ts"
import { MAX_RECENT_CRON_RUNS } from "#shared/cron/types.ts"
import type { StoreEvent } from "#server/events.ts"


function makeStorage(initial: Record<string, string> = {}): StorageBackend & {
  written: Map<string, string>
  appended: Map<string, string[]>
  renamed: Array<[string, string]>
} {
  const files = new Map<string, string>(Object.entries(initial))
  const written = new Map<string, string>()
  const appended = new Map<string, string[]>()
  const renamed: Array<[string, string]> = []

  return {
    written,
    appended,
    renamed,
    mkdir: async () => {},
    exists: async (p) => files.has(p),
    existsSync: (p) => files.has(p),
    size: async (p) => {
      const content = files.get(p)
      return content ? content.length : 0
    },
    readText: async (p) => {
      const content = files.get(p)
      if (content === undefined) throw new Error(`File not found: ${p}`)
      return content
    },
    sizeSync: (p) => Buffer.byteLength(files.get(p) ?? ""),
    readSliceSync: (p, start, end) => Buffer.from(files.get(p) ?? "").subarray(start, end),
    readTextSync: (p) => {
      const content = files.get(p)
      if (content === undefined) throw new Error(`File not found: ${p}`)
      return content
    },
    writeText: async (p, content) => {
      files.set(p, content)
      written.set(p, content)
    },
    appendText: async (p, content) => {
      const existing = files.get(p) ?? ""
      files.set(p, existing + content)
      const list = appended.get(p) ?? []
      list.push(content)
      appended.set(p, list)
    },
    rename: async (from, to) => {
      const content = files.get(from)
      if (content !== undefined) {
        files.set(to, content)
        files.delete(from)
      }
      renamed.push([from, to])
    },
    remove: async (p) => { files.delete(p) },
  }
}

const LAYOUT = storeLayoutFor("/data")

describe("loadSnapshotIntoState", () => {
  test("returns empty result when snapshot file does not exist", async () => {
    const storage = makeStorage()
    const state = createEmptyState()
    const legacyMessages = new Map<string, TranscriptEntry[]>()
    let clearCalled = false
    const result = await loadSnapshotIntoState(
      storage, "/data/snapshot.json", state, legacyMessages,
      async () => { clearCalled = true },
    )
    expect(result).toEqual({ snapshotHasLegacyMessages: false, legacySidebarProjectOrder: [] })
    expect(clearCalled).toBe(false)
    expect(state.projectsById.size).toBe(0)
  })

  test("a blank snapshot left by a storage reset does not wipe the event logs on the next boot", async () => {
    const projectsLog = `${JSON.stringify({ v: STORE_VERSION, type: "project_opened", timestamp: 100, projectId: "p1", localPath: "/work", title: "Work" })}\n`
    const storage = makeStorage({ "/data/snapshot.json": "", "/data/projects.jsonl": projectsLog })
    const store = new EventStore("/data", storage)
    await store.initialize()
    expect(store.getProject("p1")?.title).toBe("Work")
    expect(await storage.readText("/data/projects.jsonl")).toBe(projectsLog)
  })

  test("calls clearStorage and returns empty when version mismatches", async () => {
    const snapshot = { v: 999, generatedAt: 0, projects: [], chats: [] } as unknown as SnapshotFile
    const storage = makeStorage({ "/data/snapshot.json": JSON.stringify(snapshot) })
    const state = createEmptyState()
    let clearCalled = false
    const result = await loadSnapshotIntoState(
      storage, "/data/snapshot.json", state, new Map(),
      async () => { clearCalled = true },
    )
    expect(clearCalled).toBe(true)
    expect(result).toEqual({ snapshotHasLegacyMessages: false, legacySidebarProjectOrder: [] })
  })

  test("populates state.projectsById and projectIdsByPath from snapshot", async () => {
    const snapshot: SnapshotFile = {
      v: STORE_VERSION,
      generatedAt: 100,
      projects: [{
        id: "proj-1",
        localPath: "/home/user/project",
        title: "My Project",
        createdAt: 1,
        updatedAt: 1,
      }],
      chats: [],
    }
    const storage = makeStorage({ "/data/snapshot.json": JSON.stringify(snapshot) })
    const state = createEmptyState()
    await loadSnapshotIntoState(storage, "/data/snapshot.json", state, new Map(), async () => {})
    expect(state.projectsById.has("proj-1")).toBe(true)
    expect(state.projectIdsByPath.get("/home/user/project")).toBe("proj-1")
  })

  test("populates chatsById from snapshot", async () => {
    const snapshot: SnapshotFile = {
      v: STORE_VERSION,
      generatedAt: 100,
      projects: [],
      chats: [{
        id: "chat-1",
        projectId: "proj-1",
        title: "Test Chat",
        createdAt: 1,
        updatedAt: 1,
        unread: false,
        provider: null,
        planMode: false,
        sourceHash: null,
        lastTurnOutcome: null,
        sessionTokensByProvider: {},
        pendingForkSessionToken: null,
      }],
    }
    const storage = makeStorage({ "/data/snapshot.json": JSON.stringify(snapshot) })
    const state = createEmptyState()
    await loadSnapshotIntoState(storage, "/data/snapshot.json", state, new Map(), async () => {})
    expect(state.chatsById.has("chat-1")).toBe(true)
    expect(state.chatsById.get("chat-1")?.unread).toBe(false)
  })

  test("converges an already-bloated cron history from the snapshot", async () => {
    const events: ChatAutomationEvent[] = [{
      v: 3,
      kind: "cron_armed",
      chatId: "chat-1",
      scheduleId: "job-1",
      timestamp: 1,
      instruction: "check ci",
      mode: "inline",
      scheduleText: "every 5m",
      schedule: { type: "interval", ms: 300_000 },
    }]
    for (let i = 0; i < 250; i += 1) {
      events.push(
        { v: 3, kind: "cron_run_started", chatId: "chat-1", scheduleId: "job-1", timestamp: 100 + i * 10, runId: `r${i}` },
        { v: 3, kind: "cron_run_outcome", chatId: "chat-1", scheduleId: "job-1", timestamp: 101 + i * 10, runId: `r${i}`, ok: true },
      )
    }
    const snapshot: SnapshotFile = {
      v: STORE_VERSION,
      generatedAt: 100,
      projects: [],
      chats: [],
      autoContinueEvents: [{ chatId: "chat-1", events }],
    }
    const storage = makeStorage({ "/data/snapshot.json": JSON.stringify(snapshot) })
    const state = createEmptyState()
    await loadSnapshotIntoState(storage, "/data/snapshot.json", state, new Map(), async () => {})

    const kept = state.autoContinueEventsByChatId.get("chat-1") ?? []
    expect(kept.filter((e) => e.kind === "cron_run_started")).toHaveLength(MAX_RECENT_CRON_RUNS)
    expect(deriveCronJobs(kept, "chat-1", 1_000_000)).toEqual(deriveCronJobs(events, "chat-1", 1_000_000))
  })

  test("sets snapshotHasLegacyMessages when messages field present", async () => {
    const snapshot: SnapshotFile = {
      v: STORE_VERSION,
      generatedAt: 100,
      projects: [],
      chats: [],
      messages: [{ chatId: "c1", entries: [] }],
    }
    const storage = makeStorage({ "/data/snapshot.json": JSON.stringify(snapshot) })
    const legacyMessages = new Map<string, TranscriptEntry[]>()
    const result = await loadSnapshotIntoState(
      storage, "/data/snapshot.json", createEmptyState(), legacyMessages, async () => {},
    )
    expect(result.snapshotHasLegacyMessages).toBe(true)
    expect(legacyMessages.has("c1")).toBe(true)
  })

  test("returns legacySidebarProjectOrder from snapshot", async () => {
    const snapshot: SnapshotFile = {
      v: STORE_VERSION,
      generatedAt: 100,
      projects: [],
      chats: [],
      sidebarProjectOrder: ["proj-2", "proj-1"],
    }
    const storage = makeStorage({ "/data/snapshot.json": JSON.stringify(snapshot) })
    const result = await loadSnapshotIntoState(
      storage, "/data/snapshot.json", createEmptyState(), new Map(), async () => {},
    )
    expect(result.legacySidebarProjectOrder).toEqual(["proj-2", "proj-1"])
  })

  test("calls clearStorage and returns empty on JSON parse error", async () => {
    const storage = makeStorage({ "/data/snapshot.json": "{ invalid json" })
    const state = createEmptyState()
    let clearCalled = false
    const result = await loadSnapshotIntoState(
      storage, "/data/snapshot.json", state, new Map(),
      async () => { clearCalled = true },
    )
    expect(clearCalled).toBe(true)
    expect(result).toEqual({ snapshotHasLegacyMessages: false, legacySidebarProjectOrder: [] })
  })

  test("migrates legacy sessionToken to sessionTokensByProvider", async () => {
    const legacyChat = {
      id: "chat-1",
      projectId: "proj-1",
      title: "T",
      createdAt: 1,
      updatedAt: 1,
      unread: false,
      provider: "claude" as const,
      sessionToken: "tok-123",
      sessionTokensByProvider: undefined,
      pendingForkSessionToken: null,
    }
    const snapshot = { v: STORE_VERSION, generatedAt: 1, projects: [], chats: [legacyChat] }
    const storage = makeStorage({ "/data/snapshot.json": JSON.stringify(snapshot) })
    const state = createEmptyState()
    await loadSnapshotIntoState(storage, "/data/snapshot.json", state, new Map(), async () => {})
    const chat = state.chatsById.get("chat-1")
    expect(chat?.sessionTokensByProvider?.claude).toBe("tok-123")
  })
})

describe("buildSnapshotFile", () => {
  test("returns snapshot with correct version and empty arrays", () => {
    const state = createEmptyState()
    const result = buildSnapshotFile(state, [])
    expect(result.v).toBe(STORE_VERSION)
    expect(result.projects).toEqual([])
    expect(result.chats).toEqual([])
    expect(result.queuedMessages).toEqual([])
    expect(result.autoContinueEvents).toEqual([])
    expect(result.stacks).toEqual([])
  })

  test("includes only non-deleted chats", () => {
    const state = createEmptyState()
    state.chatsById.set("c1", {
      id: "c1", projectId: "p1", title: "A", createdAt: 1, updatedAt: 1, unread: false,
      provider: null, planMode: false, sourceHash: null, lastTurnOutcome: null,
      sessionTokensByProvider: {}, pendingForkSessionToken: null,
    })
    state.chatsById.set("c2", {
      id: "c2", projectId: "p1", title: "B", createdAt: 1, updatedAt: 1, unread: false,
      provider: null, planMode: false, sourceHash: null, lastTurnOutcome: null,
      sessionTokensByProvider: {}, pendingForkSessionToken: null,
      deletedAt: 99,
    })
    const result = buildSnapshotFile(state, [])
    expect(result.chats.map((c) => c.id)).toEqual(["c1"])
  })

  test("serializes stacks correctly", () => {
    const state = createEmptyState()
    state.stacksById.set("stack-1", {
      id: "stack-1",
      title: "My Stack",
      projectIds: ["p1", "p2"],
      createdAt: 1,
      updatedAt: 1,
    })
    const result = buildSnapshotFile(state, [])
    expect(result.stacks).toHaveLength(1)
    expect(result.stacks![0].projectIds).toEqual(["p1", "p2"])
  })
})

describe("truncateLogsAfterSnapshot", () => {
  test("writes snapshot JSON and clears all compactable log files", async () => {
    const storage = makeStorage({
      [LAYOUT.snapshotPath]: "old",
      ...Object.fromEntries(REPLAYED_LOGS.map((name) => [LAYOUT.logPath(name), "data"])),
    })
    await truncateLogsAfterSnapshot(storage, LAYOUT, '{"v":3}')
    expect(await storage.readText(LAYOUT.snapshotPath)).toBe('{"v":3}')
    const uncleared: string[] = []
    for (const name of REPLAYED_LOGS) {
      if (await storage.size(LAYOUT.logPath(name)) > 0) uncleared.push(name)
    }
    expect(uncleared).toEqual([])
  })
})

describe("calcShouldTruncateLogs", () => {
  test("returns false when combined size is below threshold", async () => {
    const storage = makeStorage(
      Object.fromEntries(REPLAYED_LOGS.map((name) => [LAYOUT.logPath(name), "small"])),
    )
    const result = await calcShouldTruncateLogs(storage, LAYOUT)
    expect(result).toBe(false)
  })

  test("returns true when combined size meets 2 MiB threshold", async () => {
    const bigData = "x".repeat(2 * 1024 * 1024)
    const storage = makeStorage({ "/data/projects.jsonl": bigData })
    const result = await calcShouldTruncateLogs(storage, LAYOUT)
    expect(result).toBe(true)
  })

  test("counts the chat-tasks log toward the truncation threshold", async () => {
    const bigData = "x".repeat(2 * 1024 * 1024)
    const storage = makeStorage({ [LAYOUT.logPath("chat-tasks")]: bigData })
    const result = await calcShouldTruncateLogs(storage, LAYOUT)
    expect(result).toBe(true)
  })
})

describe("readSidebarOrderFromProjectsLog", () => {
  test("returns empty array if file does not exist", async () => {
    const storage = makeStorage()
    const result = await readSidebarOrderFromProjectsLog(storage, LAYOUT)
    expect(result).toEqual([])
  })

  test("returns empty array if file is empty", async () => {
    const storage = makeStorage({ "/data/projects.jsonl": "" })
    const result = await readSidebarOrderFromProjectsLog(storage, LAYOUT)
    expect(result).toEqual([])
  })

  test("extracts projectIds from sidebar_project_order_set events", async () => {
    const event = JSON.stringify({
      v: STORE_VERSION, type: "sidebar_project_order_set",
      timestamp: 1, projectIds: ["p2", "p1"],
    })
    const storage = makeStorage({ "/data/projects.jsonl": `${event}\n` })
    const result = await readSidebarOrderFromProjectsLog(storage, LAYOUT)
    expect(result).toEqual(["p2", "p1"])
  })

  test("returns last seen order if multiple events present", async () => {
    const e1 = JSON.stringify({ v: STORE_VERSION, type: "sidebar_project_order_set", timestamp: 1, projectIds: ["p1"] })
    const e2 = JSON.stringify({ v: STORE_VERSION, type: "sidebar_project_order_set", timestamp: 2, projectIds: ["p2", "p1"] })
    const storage = makeStorage({ "/data/projects.jsonl": `${e1}\n${e2}\n` })
    const result = await readSidebarOrderFromProjectsLog(storage, LAYOUT)
    expect(result).toEqual(["p2", "p1"])
  })

  test("a literal null line never throws out of the migration", async () => {
    const sidebarEvent = JSON.stringify({ v: STORE_VERSION, type: "sidebar_project_order_set", timestamp: 2, projectIds: ["p1"] })
    const trailing = makeStorage({ "/data/projects.jsonl": `${sidebarEvent}\nnull\n` })
    expect(await readSidebarOrderFromProjectsLog(trailing, LAYOUT)).toEqual(["p1"])
    const mid = makeStorage({ "/data/projects.jsonl": `null\n${sidebarEvent}\n` })
    expect(await readSidebarOrderFromProjectsLog(mid, LAYOUT)).toEqual([])
  })

  test("skips non-sidebar events", async () => {
    const projectEvent = JSON.stringify({ v: STORE_VERSION, type: "project_opened", timestamp: 1, projectId: "p1", localPath: "/", title: "t" })
    const sidebarEvent = JSON.stringify({ v: STORE_VERSION, type: "sidebar_project_order_set", timestamp: 2, projectIds: ["p1"] })
    const storage = makeStorage({ "/data/projects.jsonl": `${projectEvent}\n${sidebarEvent}\n` })
    const result = await readSidebarOrderFromProjectsLog(storage, LAYOUT)
    expect(result).toEqual(["p1"])
  })
})

describe("writeSidebarOrderFile", () => {
  test("writes projectIds as JSON to the sidebar order file", async () => {
    const storage = makeStorage()
    await writeSidebarOrderFile(storage, LAYOUT, ["p1", "p2"])
    const written = storage.written.get("/data/sidebar-order.json")
    expect(written).toBeDefined()
    const parsed = JSON.parse(written!)
    expect(parsed).toEqual(["p1", "p2"])
  })
})

describe("loadSidebarOrder", () => {
  test("reads from dedicated sidebar-order.json when it exists", async () => {
    const storage = makeStorage({
      "/data/sidebar-order.json": JSON.stringify(["p3", "p1", "p2"]),
    })
    const result = await loadSidebarOrder(storage, LAYOUT, [])
    expect(result).toEqual(["p3", "p1", "p2"])
  })

  test("returns empty array if sidebar-order.json is blank", async () => {
    const storage = makeStorage({ "/data/sidebar-order.json": "   " })
    const result = await loadSidebarOrder(storage, LAYOUT, [])
    expect(result).toEqual([])
  })

  test("migrates from projects.jsonl when sidebar-order.json absent", async () => {
    const sidebarEvent = JSON.stringify({
      v: STORE_VERSION, type: "sidebar_project_order_set", timestamp: 1, projectIds: ["p2", "p1"],
    })
    const storage = makeStorage({ "/data/projects.jsonl": `${sidebarEvent}\n` })
    const result = await loadSidebarOrder(storage, LAYOUT, [])
    expect(result).toEqual(["p2", "p1"])
    expect(storage.written.has("/data/sidebar-order.json")).toBe(true)
  })

  test("falls back to legacySidebarProjectOrder when no file or log events", async () => {
    const storage = makeStorage()
    const result = await loadSidebarOrder(storage, LAYOUT, ["p4"])
    expect(result).toEqual(["p4"])
  })
})

describe("computeLegacyTranscriptStats", () => {
  test("returns hasLegacyData false when nothing present", async () => {
    const storage = makeStorage({ "/data/messages.jsonl": "" })
    const result = await computeLegacyTranscriptStats(storage, LAYOUT, false, new Map())
    expect(result.hasLegacyData).toBe(false)
    expect(result.sources).toEqual([])
  })

  test("includes snapshot source when snapshotHasLegacyMessages is true", async () => {
    const storage = makeStorage({ "/data/messages.jsonl": "" })
    const result = await computeLegacyTranscriptStats(storage, LAYOUT, true, new Map())
    expect(result.hasLegacyData).toBe(true)
    expect(result.sources).toContain("snapshot")
  })

  test("includes messages_log source when messages.jsonl is non-empty", async () => {
    const storage = makeStorage({ "/data/messages.jsonl": "some content" })
    const result = await computeLegacyTranscriptStats(storage, LAYOUT, false, new Map())
    expect(result.hasLegacyData).toBe(true)
    expect(result.sources).toContain("messages_log")
  })

  test("counts entries and chats from legacyMessages map", async () => {
    const storage = makeStorage({ "/data/messages.jsonl": "" })
    const legacyMessages = new Map<string, TranscriptEntry[]>([
      ["c1", [{ _id: "a", createdAt: 1, kind: "user_prompt", content: "" }]],
      ["c2", [
        { _id: "b", createdAt: 2, kind: "user_prompt", content: "" },
        { _id: "c", createdAt: 3, kind: "user_prompt", content: "" },
      ]],
    ])
    const result = await computeLegacyTranscriptStats(storage, LAYOUT, false, legacyMessages)
    expect(result.chatCount).toBe(2)
    expect(result.entryCount).toBe(3)
    expect(result.hasLegacyData).toBe(true)
  })
})

describe("migrateLegacyTranscripts", () => {
  test("returns false immediately when no legacy data", async () => {
    const storage = makeStorage()
    const stats: LegacyTranscriptStats = { hasLegacyData: false, sources: [], chatCount: 0, entryCount: 0 }
    const result = await migrateLegacyTranscripts(
      storage, LAYOUT, stats,
      new Map(),
      () => {}, async () => {}, () => {},
    )
    expect(result).toBe(false)
  })

  test("writes per-chat transcript files and calls callbacks on success", async () => {
    const storage = makeStorage()
    const legacyMessages = new Map<string, TranscriptEntry[]>([
      ["chat-1", [{ _id: "e1", createdAt: 1, kind: "user_prompt", content: "hello" }]],
    ])
    const stats: LegacyTranscriptStats = {
      hasLegacyData: true,
      sources: ["snapshot"],
      chatCount: 1,
      entryCount: 1,
    }
    let clearCalled = false
    let snapshotCalled = false
    let cacheCalled = false
    const messages: string[] = []

    const result = await migrateLegacyTranscripts(
      storage,
      LAYOUT,
      stats,
      legacyMessages,
      () => { clearCalled = true },
      async () => { snapshotCalled = true },
      () => { cacheCalled = true },
      (msg) => messages.push(msg),
    )

    expect(result).toBe(true)
    expect(clearCalled).toBe(true)
    expect(snapshotCalled).toBe(true)
    expect(cacheCalled).toBe(true)

    expect(storage.renamed).toHaveLength(1)
    expect(storage.renamed[0][1]).toBe("/data/transcripts/chat-1.jsonl")
    expect(messages.some((m) => m.includes("migration complete"))).toBe(true)
  })
})

describe("loadAndReplayLogs", () => {
  test("a store that was already reset neither replays its logs nor resets again", async () => {
    const live = JSON.stringify({ v: STORE_VERSION, type: "project_opened", timestamp: 1, projectId: "p1", localPath: "/", title: "T" })
    const incompatible = JSON.stringify({ v: 999, type: "chat_created", timestamp: 2 })
    const storage = makeStorage({
      [LAYOUT.logPath("projects")]: `${live}\n`,
      [LAYOUT.logPath("chats")]: `${incompatible}\n`,
    })
    let applied = 0
    let resets = 0
    await loadAndReplayLogs(
      storage, LAYOUT,
      () => true,
      () => { applied++ },
      async () => { resets++ },
      () => {},
    )
    expect({ applied, resets }).toEqual({ applied: 0, resets: 0 })
  })

  test("applies events from multiple log files in timestamp order", async () => {
    const e1 = JSON.stringify({ v: STORE_VERSION, type: "project_opened", timestamp: 200, projectId: "p1", localPath: "/", title: "T" })
    const e2 = JSON.stringify({ v: STORE_VERSION, type: "project_opened", timestamp: 100, projectId: "p2", localPath: "/2", title: "T2" })
    const storage = makeStorage({
      "/data/projects.jsonl": `${e1}\n`,
      "/data/stacks.jsonl": `${e2}\n`,
    })

    const applied: StoreEvent[] = []
    await loadAndReplayLogs(
      storage, LAYOUT,
      () => false,
      (event) => { applied.push(event) },
      async () => {},
      () => {},
    )

    expect(applied).toHaveLength(2)
    const first = applied[0] as Extract<typeof applied[0], { type: "project_opened" }>
    expect(first.type).toBe("project_opened")
    expect((first as { projectId?: string }).projectId).toBe("p2")
  })

  test("an incompatible log resets storage and drops the events already read from earlier logs", async () => {
    const live = JSON.stringify({ v: STORE_VERSION, type: "project_opened", timestamp: 1, projectId: "p1", localPath: "/", title: "T" })
    const incompatible = JSON.stringify({ v: 999, type: "chat_created", timestamp: 2 })
    const storage = makeStorage({
      [LAYOUT.logPath("projects")]: `${live}\n`,
      [LAYOUT.logPath("chats")]: `${incompatible}\n`,
    })
    let applied = 0
    let storageReset = false
    await loadAndReplayLogs(
      storage, LAYOUT,
      () => storageReset,
      () => { applied++ },
      async () => { storageReset = true },
      () => {},
    )
    expect({ applied, storageReset }).toEqual({ applied: 0, storageReset: true })
  })

  test("calls onReplayChatProviderClear after successful replay", async () => {
    const storage = makeStorage()
    let cleared = false
    await loadAndReplayLogs(
      storage, LAYOUT,
      () => false,
      () => {},
      async () => {},
      () => { cleared = true },
    )
    expect(cleared).toBe(true)
  })

  test("an unknown event type is skipped and the rest of the log still replays", async () => {
    const turns = [
      JSON.stringify({ v: STORE_VERSION, type: "turn_started", timestamp: 110, chatId: "c1", turnId: "t1" }),
      JSON.stringify({ v: STORE_VERSION, type: "turn_resume_attempted", timestamp: 120, chatId: "c1", turnId: "t1" }),
      JSON.stringify({ v: STORE_VERSION, type: "turn_finished", timestamp: 130, chatId: "c1", turnId: "t1" }),
    ].map((line) => `${line}\n`).join("")
    const live = JSON.stringify({ v: STORE_VERSION, type: "project_opened", timestamp: 100, projectId: "p1", localPath: "/", title: "T" })
    const storage = makeStorage({
      "/data/turns.jsonl": turns,
      "/data/projects.jsonl": `${live}\n`,
    })

    const applied: StoreEvent[] = []
    let clearCalled = false
    await loadAndReplayLogs(
      storage, LAYOUT,
      () => false,
      (event) => { applied.push(event) },
      async () => { clearCalled = true },
      () => {},
    )

    expect(applied.map((e): string => ("type" in e ? e.type : e.kind)))
      .toEqual(["project_opened", "turn_started", "turn_resume_attempted", "turn_finished"])
    expect(clearCalled).toBe(false)
    expect(storage.readTextSync("/data/turns.jsonl")).toBe(turns)
  })

  test("a legacy orch.jsonl is neither replayed nor rewritten", async () => {
    const legacy = [
      JSON.stringify({ v: STORE_VERSION, type: "orch_run_created", timestamp: 50, runId: "run-1", config: {}, tasks: [] }),
      JSON.stringify({ v: STORE_VERSION, type: "orch_task_claimed", timestamp: 60, runId: "run-1", taskId: "t1" }),
      JSON.stringify({ v: STORE_VERSION, type: "orch_run_completed", timestamp: 70, runId: "run-1" }),
    ].map((line) => `${line}\n`).join("")
    const live = JSON.stringify({ v: STORE_VERSION, type: "project_opened", timestamp: 100, projectId: "p1", localPath: "/", title: "T" })
    const storage = makeStorage({
      "/data/orch.jsonl": legacy,
      "/data/projects.jsonl": `${live}\n`,
    })

    const applied: StoreEvent[] = []
    let clearCalled = false
    await loadAndReplayLogs(
      storage, LAYOUT,
      () => false,
      (event) => { applied.push(event) },
      async () => { clearCalled = true },
      () => {},
    )

    expect(applied.map((e) => ("type" in e ? e.type : e.kind))).toEqual(["project_opened"])
    expect(clearCalled).toBe(false)
    expect(storage.readTextSync("/data/orch.jsonl")).toBe(legacy)
    expect(storage.written.has("/data/orch.jsonl")).toBe(false)
  })
})
