import { describe, test, expect } from "vite-plus/test"
import { mkdirSync, mkdtempSync, rmSync, symlinkSync } from "node:fs"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { EventStore } from "#server/event-store.ts"
import { storeLayoutFor, type StoreLogName } from "#server/event-logs.ts"
import { realFolderPath } from "#server/project-paths-io.adapter.ts"
import { InMemoryStorageBackend } from "#server/test-helpers/in-memory-storage.ts"
import { deriveSidebarData } from "#server/read-models.ts"
import { STORE_VERSION } from "#shared/types.ts"
import { createTestEventStore } from "#server/storage/test-helpers.ts"

async function createTempDataDir(): Promise<string> {
  return `/virtual/chat-bindings-test-${crypto.randomUUID()}`
}

async function buildStoreWithProjects(paths: string[]) {
  const layout = storeLayoutFor(await createTempDataDir())
  const storage = new InMemoryStorageBackend()
  const store = new EventStore(layout.dataDir, storage, undefined, () => null)
  await store.initialize()
  const projectIds: string[] = []
  for (const p of paths) {
    const project = await store.openProject(p, p)
    projectIds.push(project.id)
  }
  return { store, projectIds, readLog: (name: StoreLogName) => storage.readTextSync(layout.logPath(name)) }
}

describe("createChat with bound projects", () => {
  test("keeps the bindings it was given", async () => {
    const { store, projectIds: [p1, p2] } = await buildStoreWithProjects(["/tmp/p1", "/tmp/p2"])
    const chat = await store.createChat(p1, {
      stackBindings: [
        { projectId: p1, worktreePath: "/tmp/p1", role: "primary" },
        { projectId: p2, worktreePath: "/tmp/p2", role: "additional" },
      ],
    })
    expect(chat.stackBindings).toEqual([
      { projectId: p1, worktreePath: "/tmp/p1", role: "primary" },
      { projectId: p2, worktreePath: "/tmp/p2", role: "additional" },
    ])
  })

  test("a chat created with no bindings has none", async () => {
    const { store, projectIds: [p1] } = await buildStoreWithProjects(["/tmp/p1"])
    const chat = await store.createChat(p1)
    expect(chat.stackBindings).toBeUndefined()
  })
})

test("createChat accepts a lone worktree binding", async () => {
  const { store, projectIds: [p1] } = await buildStoreWithProjects(["/tmp/p1"])
  const chat = await store.createChat(p1, {
    stackBindings: [{ projectId: p1, worktreePath: "/tmp/wt/card-1", role: "primary" }],
  })
  expect(chat.stackBindings).toEqual([{ projectId: p1, worktreePath: "/tmp/wt/card-1", role: "primary" }])
})

test("createChat rejects bindings with no primary", async () => {
  const { store, projectIds: [p1, p2] } = await buildStoreWithProjects(["/tmp/p1", "/tmp/p2"])
  await expect(store.createChat(p1, {
    stackBindings: [
      { projectId: p1, worktreePath: "/tmp/p1", role: "additional" },
      { projectId: p2, worktreePath: "/tmp/p2", role: "additional" },
    ],
  })).rejects.toThrow(/primary/u)
})

test("createChat rejects two primaries", async () => {
  const { store, projectIds: [p1, p2] } = await buildStoreWithProjects(["/tmp/p1", "/tmp/p2"])
  await expect(store.createChat(p1, {
    stackBindings: [
      { projectId: p1, worktreePath: "/tmp/p1", role: "primary" },
      { projectId: p2, worktreePath: "/tmp/p2", role: "primary" },
    ],
  })).rejects.toThrow(/Exactly one primary/u)
})

test("createChat rejects primary projectId not equal to top-level projectId arg", async () => {
  const { store, projectIds: [p1, p2] } = await buildStoreWithProjects(["/tmp/p1", "/tmp/p2"])
  await expect(store.createChat(p1, {
    stackBindings: [
      { projectId: p2, worktreePath: "/tmp/p2", role: "primary" },
      { projectId: p1, worktreePath: "/tmp/p1", role: "additional" },
    ],
  })).rejects.toThrow(/Primary binding projectId/u)
})

test("createChat rejects empty worktreePath", async () => {
  const { store, projectIds: [p1, p2] } = await buildStoreWithProjects(["/tmp/p1", "/tmp/p2"])
  await expect(store.createChat(p1, {
    stackBindings: [
      { projectId: p1, worktreePath: "", role: "primary" },
      { projectId: p2, worktreePath: "/tmp/p2", role: "additional" },
    ],
  })).rejects.toThrow(/worktreePath/u)
})

test("Replay preserves chat stackBindings", async () => {
  const dir = await createTempDataDir()
  const store1 = createTestEventStore(dir)
  await store1.initialize()
  const pa = await store1.openProject("/tmp/a", "A")
  const pb = await store1.openProject("/tmp/b", "B")
  const chat = await store1.createChat(pa.id, {
    stackBindings: [
      { projectId: pa.id, worktreePath: "/tmp/a", role: "primary" },
      { projectId: pb.id, worktreePath: "/tmp/b", role: "additional" },
    ],
  })

  const store2 = createTestEventStore(dir)
  await store2.initialize()
  const replayed = store2.getChat(chat.id)
  expect(replayed?.stackBindings).toEqual(chat.stackBindings)
})

test("a chat recorded while stacks existed still loads, keeps its projects and is listed under its own project", async () => {
  const layout = storeLayoutFor(await createTempDataDir())
  const storage = new InMemoryStorageBackend()
  const bindings = [
    { projectId: "p1", worktreePath: "/tmp/a", role: "primary" },
    { projectId: "p2", worktreePath: "/tmp/b", role: "additional" },
  ]
  const jsonl = (events: object[]) => events.map((event) => `${JSON.stringify({ v: STORE_VERSION, ...event })}\n`).join("")
  await storage.writeText(layout.logPath("projects"), jsonl([
    { type: "project_opened", timestamp: 1, projectId: "p1", localPath: "/tmp/a", title: "A" },
    { type: "project_opened", timestamp: 2, projectId: "p2", localPath: "/tmp/b", title: "B" },
  ]))
  await storage.writeText(join(layout.dataDir, "stacks.jsonl"), jsonl([
    { type: "stack_added", timestamp: 3, stackId: "s1", title: "Platform", projectIds: ["p1", "p2"] },
  ]))
  await storage.writeText(layout.logPath("chats"), jsonl([
    { type: "chat_created", timestamp: 4, chatId: "c1", projectId: "p1", title: "Old stack chat", stackId: "s1", stackBindings: bindings },
  ]))

  const store = new EventStore(layout.dataDir, storage, undefined, () => null)
  await store.initialize()

  expect(store.getChat("c1")?.stackBindings).toEqual(bindings)
  const listed = deriveSidebarData(store.state).projectGroups.map((group) => [group.groupKey, group.chats.map((chat) => chat.chatId)])
  expect(listed).toEqual(expect.arrayContaining([["p1", ["c1"]], ["p2", []]]))
})

describe("project instructions", () => {
  test("round-trips through a real store and survives replay", async () => {
    const dir = await createTempDataDir()
    const store1 = createTestEventStore(dir)
    await store1.initialize()
    const pa = await store1.openProject("/tmp/a", "A")

    await store1.setProjectInstructions(pa.id, "  never edit generated/  ")

    expect(store1.getProject(pa.id)?.instructions).toBe("never edit generated/")

    const store2 = createTestEventStore(dir)
    await store2.initialize()
    expect(store2.getProject(pa.id)?.instructions).toBe("never edit generated/")
  })

  test("clearing removes the value, and the clear also replays", async () => {
    const dir = await createTempDataDir()
    const store1 = createTestEventStore(dir)
    await store1.initialize()
    const pa = await store1.openProject("/tmp/a", "A")

    await store1.setProjectInstructions(pa.id, "temporary")
    await store1.setProjectInstructions(pa.id, "")

    const store2 = createTestEventStore(dir)
    await store2.initialize()
    expect(store2.getProject(pa.id)?.instructions).toBeUndefined()
  })

  test("an unchanged write appends no event", async () => {
    const { store, projectIds: [a], readLog } = await buildStoreWithProjects(["/tmp/a"])
    await store.setProjectInstructions(a, "same")
    const written = readLog("projects")
    expect(written).toContain("project_instructions_set")
    await store.setProjectInstructions(a, "  same  ")
    expect(readLog("projects")).toBe(written)
  })
})

describe("attachChatProjects", () => {
  test("binds a second project onto a chat that had no bindings", async () => {
    const { store, projectIds: [p1, p2] } = await buildStoreWithProjects(["/tmp/p1", "/tmp/p2"])
    const chat = await store.createChat(p1)
    expect(chat.stackBindings).toBeUndefined()

    await store.attachChatProjects(chat.id, [
      { projectId: p1, worktreePath: "/tmp/p1", role: "primary" },
      { projectId: p2, worktreePath: "/tmp/p2", role: "additional" },
    ])

    expect(store.getChat(chat.id)?.stackBindings).toEqual([
      { projectId: p1, worktreePath: "/tmp/p1", role: "primary" },
      { projectId: p2, worktreePath: "/tmp/p2", role: "additional" },
    ])
  })

  test("survives replay", async () => {
    const dir = await createTempDataDir()
    const store = createTestEventStore(dir)
    await store.initialize()
    const pa = await store.openProject("/tmp/a", "A")
    const pb = await store.openProject("/tmp/b", "B")
    const chat = await store.createChat(pa.id)
    await store.attachChatProjects(chat.id, [
      { projectId: pa.id, worktreePath: "/tmp/a", role: "primary" },
      { projectId: pb.id, worktreePath: "/tmp/b", role: "additional" },
    ])
    const live = store.getChat(chat.id)?.stackBindings

    const replayed = createTestEventStore(dir)
    await replayed.initialize()
    expect(replayed.getChat(chat.id)?.stackBindings).toEqual(live!)
  })

  test("an unchanged write appends no event", async () => {
    const { store, projectIds: [p1], readLog } = await buildStoreWithProjects(["/tmp/p1"])
    const chat = await store.createChat(p1, {
      stackBindings: [{ projectId: p1, worktreePath: "/tmp/p1", role: "primary" }],
    })
    const written = readLog("chats")
    expect(written).toContain("chat_created")
    await store.attachChatProjects(chat.id, [
      { projectId: p1, worktreePath: "/tmp/p1", role: "primary" },
    ])
    expect(readLog("chats")).toBe(written)
  })

  test("rejects a primary that is not the chat's own project", async () => {
    const { store, projectIds: [p1, p2] } = await buildStoreWithProjects(["/tmp/p1", "/tmp/p2"])
    const chat = await store.createChat(p1)
    await expect(store.attachChatProjects(chat.id, [
      { projectId: p2, worktreePath: "/tmp/p2", role: "primary" },
      { projectId: p1, worktreePath: "/tmp/p1", role: "additional" },
    ])).rejects.toThrow(/Primary binding projectId/u)
  })

  test("rejects a duplicate projectId", async () => {
    const { store, projectIds: [p1] } = await buildStoreWithProjects(["/tmp/p1"])
    const chat = await store.createChat(p1)
    await expect(store.attachChatProjects(chat.id, [
      { projectId: p1, worktreePath: "/tmp/p1", role: "primary" },
      { projectId: p1, worktreePath: "/tmp/other", role: "additional" },
    ])).rejects.toThrow(/Duplicate projectId/u)
  })

  test("rejects an unknown project", async () => {
    const { store, projectIds: [p1] } = await buildStoreWithProjects(["/tmp/p1"])
    const chat = await store.createChat(p1)
    await expect(store.attachChatProjects(chat.id, [
      { projectId: p1, worktreePath: "/tmp/p1", role: "primary" },
      { projectId: "ghost", worktreePath: "/tmp/ghost", role: "additional" },
    ])).rejects.toThrow(/Project not found/u)
  })
})

describe("openProject folder identity", () => {
  test("opening a saved folder through another path to it returns the saved project, a hidden one comes back with its id and path, and a sibling worktree stays separate", async () => {
    const root = mkdtempSync(join(tmpdir(), "kanna-alias-"))
    try {
      mkdirSync(join(root, "app"))
      mkdirSync(join(root, "app-feature"))
      symlinkSync(join(root, "app"), join(root, "app-link"))
      const store = new EventStore(`/virtual/alias-${crypto.randomUUID()}`, new InMemoryStorageBackend(), undefined, realFolderPath)
      await store.initialize()

      const saved = await store.openProject(join(root, "app-link"))
      expect((await store.openProject(join(root, "app"))).id).toBe(saved.id)
      expect((await store.openProject(join(root, "app-feature"))).id).not.toBe(saved.id)

      await store.removeProject(saved.id)
      const reopened = await store.openProject(join(root, "app"))
      expect(reopened).toMatchObject({ id: saved.id, localPath: join(root, "app-link") })
    } finally {
      rmSync(root, { recursive: true, force: true })
    }
  })
})
