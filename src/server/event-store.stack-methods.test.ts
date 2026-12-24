import { describe, test, expect } from "vite-plus/test"
import { mkdirSync, mkdtempSync, rmSync, symlinkSync } from "node:fs"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { EventStore } from "#server/event-store.ts"
import { storeLayoutFor, type StoreLogName } from "#server/event-logs.ts"
import { realFolderPath } from "#server/project-paths-io.adapter.ts"
import { InMemoryStorageBackend } from "#server/test-helpers/in-memory-storage.ts"
import { createTestEventStore } from "#server/storage/test-helpers.ts"

async function createTempDataDir(): Promise<string> {
  return `/virtual/stack-test-${crypto.randomUUID()}`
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

describe("Replay determinism", () => {
  test("Replay produces identical state to live mutations", async () => {
    const dir = await createTempDataDir()

    const store1 = createTestEventStore(dir)
    await store1.initialize()
    const pa = await store1.openProject("/tmp/a", "A")
    const pb = await store1.openProject("/tmp/b", "B")
    const pc = await store1.openProject("/tmp/c", "C")
    const s = await store1.createStack("X", [pa.id, pb.id])
    await store1.addProjectToStack(s.id, pc.id)
    await store1.renameStack(s.id, "Renamed")
    await store1.removeProjectFromStack(s.id, pa.id)
    const liveStacks = store1.listStacks()

    const store2 = createTestEventStore(dir)
    await store2.initialize()
    const replayed = store2.listStacks()
    expect(replayed).toEqual(liveStacks)
  })
})

describe("removeProjectFromStack", () => {
  test("removeProjectFromStack removes the project", async () => {
    const { store, projectIds: [p1, p2, p3] } = await buildStoreWithProjects(["/tmp/p1", "/tmp/p2", "/tmp/p3"])
    const stack = await store.createStack("My Stack", [p1, p2, p3])
    await store.removeProjectFromStack(stack.id, p3)
    expect(store.getStack(stack.id)?.projectIds).toEqual([p1, p2])
  })

  test("removeProjectFromStack blocks dropping below 2 members", async () => {
    const { store, projectIds: [p1, p2] } = await buildStoreWithProjects(["/tmp/p1", "/tmp/p2"])
    const stack = await store.createStack("Two Members", [p1, p2])
    await expect(store.removeProjectFromStack(stack.id, p1)).rejects.toThrow(
      /Stack must keep at least 2 projects\. Delete the stack instead\./u,
    )
  })

  test("removeProjectFromStack on non-member is idempotent", async () => {
    const { store, projectIds: [p1, p2, p3] } = await buildStoreWithProjects(["/tmp/p1", "/tmp/p2", "/tmp/p3"])
    const stack = await store.createStack("My Stack", [p1, p2])
    await expect(store.removeProjectFromStack(stack.id, p3)).resolves.toBeUndefined()
    expect(store.getStack(stack.id)?.projectIds).toEqual([p1, p2])
  })

  test("removeProjectFromStack on unknown stack throws", async () => {
    const { store, projectIds: [p1] } = await buildStoreWithProjects(["/tmp/p1"])
    await expect(store.removeProjectFromStack("nonexistent-id", p1)).rejects.toThrow(/Stack not found/u)
  })
})

describe("addProjectToStack", () => {
  test("addProjectToStack appends the project id", async () => {
    const { store, projectIds: [p1, p2, p3] } = await buildStoreWithProjects(["/tmp/p1", "/tmp/p2", "/tmp/p3"])
    const stack = await store.createStack("My Stack", [p1, p2])
    await store.addProjectToStack(stack.id, p3)
    expect(store.getStack(stack.id)?.projectIds).toEqual([p1, p2, p3])
  })

  test("addProjectToStack on unknown stack throws", async () => {
    const { store, projectIds: [p1] } = await buildStoreWithProjects(["/tmp/p1"])
    await expect(store.addProjectToStack("nonexistent-id", p1)).rejects.toThrow(/Stack not found/u)
  })

  test("addProjectToStack with unknown project throws", async () => {
    const { store, projectIds: [p1, p2] } = await buildStoreWithProjects(["/tmp/p1", "/tmp/p2"])
    const stack = await store.createStack("My Stack", [p1, p2])
    await expect(store.addProjectToStack(stack.id, "ghost-project")).rejects.toThrow(/Project not found/u)
  })

  test("addProjectToStack with already-member project is idempotent", async () => {
    const { store, projectIds: [p1, p2] } = await buildStoreWithProjects(["/tmp/p1", "/tmp/p2"])
    const stack = await store.createStack("My Stack", [p1, p2])
    await expect(store.addProjectToStack(stack.id, p1)).resolves.toBeUndefined()
    expect(store.getStack(stack.id)?.projectIds).toEqual([p1, p2])
  })
})

describe("removeStack", () => {
  test("removeStack marks the stack deleted; getStack returns null", async () => {
    const { store, projectIds: [p1, p2] } = await buildStoreWithProjects(["/tmp/p1", "/tmp/p2"])
    const stack = await store.createStack("To Delete", [p1, p2])
    await store.removeStack(stack.id)
    expect(store.getStack(stack.id)).toBeNull()
    expect(store.listStacks()).toEqual([])
  })

  test("removeStack on unknown id throws", async () => {
    const { store } = await buildStoreWithProjects(["/tmp/p1", "/tmp/p2"])
    await expect(store.removeStack("nonexistent-id")).rejects.toThrow(/Stack not found/u)
  })

  test("removeStack on already-deleted id is idempotent (does not throw)", async () => {
    const { store, projectIds: [p1, p2] } = await buildStoreWithProjects(["/tmp/p1", "/tmp/p2"])
    const stack = await store.createStack("Twice Deleted", [p1, p2])
    await store.removeStack(stack.id)
    await expect(store.removeStack(stack.id)).resolves.toBeUndefined()
  })
})

describe("renameStack", () => {
  test("renameStack updates the title and emits stack_renamed", async () => {
    const { store, projectIds: [p1, p2] } = await buildStoreWithProjects(["/tmp/p1", "/tmp/p2"])
    const stack = await store.createStack("Original", [p1, p2])
    await store.renameStack(stack.id, "Updated")
    expect(store.getStack(stack.id)?.title).toBe("Updated")
  })

  test("renameStack on unknown id throws", async () => {
    const { store } = await buildStoreWithProjects(["/tmp/p1", "/tmp/p2"])
    await expect(store.renameStack("nonexistent-id", "New Title")).rejects.toThrow(/Stack not found/u)
  })

  test("renameStack on deleted stack throws", async () => {
    const { store, projectIds: [p1, p2] } = await buildStoreWithProjects(["/tmp/p1", "/tmp/p2"])
    const stack = await store.createStack("To Delete", [p1, p2])
    await store.removeStack(stack.id)
    await expect(store.renameStack(stack.id, "New Title")).rejects.toThrow(/Stack not found/u)
  })

  test("renameStack with empty title throws", async () => {
    const { store, projectIds: [p1, p2] } = await buildStoreWithProjects(["/tmp/p1", "/tmp/p2"])
    const stack = await store.createStack("Valid", [p1, p2])
    await expect(store.renameStack(stack.id, "  ")).rejects.toThrow(/empty/u)
  })
})

describe("createStack", () => {
  test("createStack writes a stack_added event and returns the new stack", async () => {
    const { store, projectIds: [p1, p2] } = await buildStoreWithProjects(["/tmp/p1", "/tmp/p2"])
    const stack = await store.createStack("Integration", [p1, p2])
    expect(stack.id).toMatch(/[0-9a-f-]{36}/u)
    expect(stack.title).toBe("Integration")
    expect(stack.projectIds).toEqual([p1, p2])
    expect(store.getStack(stack.id)).toEqual(stack)
  })

  test("createStack rejects fewer than 2 projects", async () => {
    const { store, projectIds: [p1] } = await buildStoreWithProjects(["/tmp/p1"])
    await expect(store.createStack("Solo", [p1])).rejects.toThrow(/at least 2 projects/u)
  })

  test("createStack rejects unknown projectId", async () => {
    const { store, projectIds: [p1] } = await buildStoreWithProjects(["/tmp/p1", "/tmp/p2"])
    await expect(store.createStack("X", [p1, "ghost"])).rejects.toThrow(/Project not found/u)
  })

  test("createStack rejects duplicate projectIds in the input", async () => {
    const { store, projectIds: [p1] } = await buildStoreWithProjects(["/tmp/p1", "/tmp/p2"])
    await expect(store.createStack("X", [p1, p1])).rejects.toThrow(/duplicate/u)
  })
})

describe("chat_created with stack fields", () => {
  test("apply preserves stackId and stackBindings on the ChatRecord", async () => {
    const { store, projectIds: [p1, p2] } = await buildStoreWithProjects(["/tmp/p1", "/tmp/p2"])
    const stack = await store.createStack("X", [p1, p2])
    const chat = await store.createChat(p1, {
      stackId: stack.id,
      stackBindings: [
        { projectId: p1, worktreePath: "/tmp/p1", role: "primary" },
        { projectId: p2, worktreePath: "/tmp/p2", role: "additional" },
      ],
    })
    expect(chat.stackId).toBe(stack.id)
    expect(chat.stackBindings).toEqual([
      { projectId: p1, worktreePath: "/tmp/p1", role: "primary" },
      { projectId: p2, worktreePath: "/tmp/p2", role: "additional" },
    ])
  })

  test("apply ignores stack fields when absent (legacy path)", async () => {
    const { store, projectIds: [p1] } = await buildStoreWithProjects(["/tmp/p1"])
    const chat = await store.createChat(p1)
    expect(chat.stackId).toBeUndefined()
    expect(chat.stackBindings).toBeUndefined()
  })
})

test("createChat rejects a stackId with no stackBindings", async () => {
  const { store, projectIds: [p1, p2] } = await buildStoreWithProjects(["/tmp/p1", "/tmp/p2"])
  const stack = await store.createStack("X", [p1, p2])
  await expect(store.createChat(p1, { stackId: stack.id })).rejects.toThrow(/requires stackBindings/u)
})

test("createChat accepts a lone worktree binding with no stack", async () => {
  const { store, projectIds: [p1] } = await buildStoreWithProjects(["/tmp/p1"])
  const chat = await store.createChat(p1, {
    stackBindings: [{ projectId: p1, worktreePath: "/tmp/wt/card-1", role: "primary" }],
  })
  expect(chat.stackId).toBeUndefined()
  expect(chat.stackBindings).toEqual([{ projectId: p1, worktreePath: "/tmp/wt/card-1", role: "primary" }])
})

test("createChat rejects bindings with no primary", async () => {
  const { store, projectIds: [p1, p2] } = await buildStoreWithProjects(["/tmp/p1", "/tmp/p2"])
  const stack = await store.createStack("X", [p1, p2])
  await expect(store.createChat(p1, {
    stackId: stack.id,
    stackBindings: [
      { projectId: p1, worktreePath: "/tmp/p1", role: "additional" },
      { projectId: p2, worktreePath: "/tmp/p2", role: "additional" },
    ],
  })).rejects.toThrow(/primary/u)
})

test("createChat rejects two primaries", async () => {
  const { store, projectIds: [p1, p2] } = await buildStoreWithProjects(["/tmp/p1", "/tmp/p2"])
  const stack = await store.createStack("X", [p1, p2])
  await expect(store.createChat(p1, {
    stackId: stack.id,
    stackBindings: [
      { projectId: p1, worktreePath: "/tmp/p1", role: "primary" },
      { projectId: p2, worktreePath: "/tmp/p2", role: "primary" },
    ],
  })).rejects.toThrow(/Exactly one primary/u)
})

test("createChat rejects binding projectId outside the stack", async () => {
  const { store, projectIds: [p1, p2] } = await buildStoreWithProjects(["/tmp/p1", "/tmp/p2", "/tmp/p3"])
  const stack = await store.createStack("X", [p1, p2])
  await expect(store.createChat(p1, {
    stackId: stack.id,
    stackBindings: [
      { projectId: p1, worktreePath: "/tmp/p1", role: "primary" },
      { projectId: store.listProjects()[2].id, worktreePath: "/tmp/p3", role: "additional" },
    ],
  })).rejects.toThrow(/not a member of stack/u)
})

test("createChat rejects primary projectId not equal to top-level projectId arg", async () => {
  const { store, projectIds: [p1, p2] } = await buildStoreWithProjects(["/tmp/p1", "/tmp/p2"])
  const stack = await store.createStack("X", [p1, p2])
  await expect(store.createChat(p1, {
    stackId: stack.id,
    stackBindings: [
      { projectId: p2, worktreePath: "/tmp/p2", role: "primary" },
      { projectId: p1, worktreePath: "/tmp/p1", role: "additional" },
    ],
  })).rejects.toThrow(/Primary binding projectId/u)
})

test("createChat rejects empty worktreePath", async () => {
  const { store, projectIds: [p1, p2] } = await buildStoreWithProjects(["/tmp/p1", "/tmp/p2"])
  const stack = await store.createStack("X", [p1, p2])
  await expect(store.createChat(p1, {
    stackId: stack.id,
    stackBindings: [
      { projectId: p1, worktreePath: "", role: "primary" },
      { projectId: p2, worktreePath: "/tmp/p2", role: "additional" },
    ],
  })).rejects.toThrow(/worktreePath/u)
})

test("Replay preserves chat stackId and stackBindings", async () => {
  const dir = await createTempDataDir()
  const store1 = createTestEventStore(dir)
  await store1.initialize()
  const pa = await store1.openProject("/tmp/a", "A")
  const pb = await store1.openProject("/tmp/b", "B")
  const stack = await store1.createStack("X", [pa.id, pb.id])
  const chat = await store1.createChat(pa.id, {
    stackId: stack.id,
    stackBindings: [
      { projectId: pa.id, worktreePath: "/tmp/a", role: "primary" },
      { projectId: pb.id, worktreePath: "/tmp/b", role: "additional" },
    ],
  })

  const store2 = createTestEventStore(dir)
  await store2.initialize()
  const replayed = store2.getChat(chat.id)
  expect(replayed?.stackId).toBe(stack.id)
  expect(replayed?.stackBindings).toEqual(chat.stackBindings)
})


describe("project + stack instructions", () => {
  test("round-trips through a real store and survives replay", async () => {
    const dir = await createTempDataDir()
    const store1 = createTestEventStore(dir)
    await store1.initialize()
    const pa = await store1.openProject("/tmp/a", "A")
    const pb = await store1.openProject("/tmp/b", "B")
    const stack = await store1.createStack("X", [pa.id, pb.id])

    await store1.setProjectInstructions(pa.id, "  never edit generated/  ")
    await store1.setStackInstructions(stack.id, "api is upstream of web")

    expect(store1.getProject(pa.id)?.instructions).toBe("never edit generated/")
    expect(store1.getStack(stack.id)?.instructions).toBe("api is upstream of web")

    const store2 = createTestEventStore(dir)
    await store2.initialize()
    expect(store2.getProject(pa.id)?.instructions).toBe("never edit generated/")
    expect(store2.getStack(stack.id)?.instructions).toBe("api is upstream of web")
  })

  test("clearing removes the value, and the clear also replays", async () => {
    const dir = await createTempDataDir()
    const store1 = createTestEventStore(dir)
    await store1.initialize()
    const pa = await store1.openProject("/tmp/a", "A")
    const pb = await store1.openProject("/tmp/b", "B")
    const stack = await store1.createStack("X", [pa.id, pb.id])

    await store1.setProjectInstructions(pa.id, "temporary")
    await store1.setStackInstructions(stack.id, "temporary")
    await store1.setProjectInstructions(pa.id, "")
    await store1.setStackInstructions(stack.id, "   ")

    const store2 = createTestEventStore(dir)
    await store2.initialize()
    expect(store2.getProject(pa.id)?.instructions).toBeUndefined()
    expect(store2.getStack(stack.id)?.instructions).toBeUndefined()
  })

  test("an unchanged write appends no event", async () => {
    const { store, projectIds: [a], readLog } = await buildStoreWithProjects(["/tmp/a"])
    await store.setProjectInstructions(a, "same")
    const written = readLog("projects")
    expect(written).toContain("project_instructions_set")
    await store.setProjectInstructions(a, "  same  ")
    expect(readLog("projects")).toBe(written)
  })

  test("a deleted stack refuses the write", async () => {
    const { store, projectIds: [p1, p2] } = await buildStoreWithProjects(["/tmp/p1", "/tmp/p2"])
    const stack = await store.createStack("Doomed", [p1, p2])
    await store.removeStack(stack.id)
    await expect(store.setStackInstructions(stack.id, "x")).rejects.toThrow(/Stack not found/u)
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
    expect(store.getChat(chat.id)?.stackId).toBeUndefined()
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

  test("attaches a project that is not a member of the chat's stack", async () => {
    const { store, projectIds: [p1, p2, p3] } = await buildStoreWithProjects(["/tmp/p1", "/tmp/p2", "/tmp/p3"])
    const stack = await store.createStack("X", [p1, p2])
    const chat = await store.createChat(p1, {
      stackId: stack.id,
      stackBindings: [
        { projectId: p1, worktreePath: "/tmp/p1", role: "primary" },
        { projectId: p2, worktreePath: "/tmp/p2", role: "additional" },
      ],
    })

    await store.attachChatProjects(chat.id, [
      { projectId: p1, worktreePath: "/tmp/p1", role: "primary" },
      { projectId: p2, worktreePath: "/tmp/p2", role: "additional" },
      { projectId: p3, worktreePath: "/tmp/p3", role: "additional" },
    ])

    expect(store.getChat(chat.id)?.stackBindings?.map((b) => b.projectId)).toEqual([p1, p2, p3])
    expect(store.getChat(chat.id)?.stackId).toBe(stack.id)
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

describe("updateStack", () => {
  test("replacing A with B when B was hidden after the form opened commits nothing, so A is never removed", async () => {
    const { store, projectIds: [a, b, c] } = await buildStoreWithProjects(["/tmp/a", "/tmp/b", "/tmp/c"])
    const stack = await store.createStack("Rail", [a, c])
    await store.removeProject(b)

    await expect(store.updateStack(stack.id, { title: "Rail renamed", instructions: "new", baseTitle: "Rail", baseInstructions: "", baseProjectIds: [a, c], projectIds: [b, c] }))
      .rejects.toThrow(/\/tmp\/b\) was hidden after this form opened/u)

    expect(store.getStack(stack.id)).toMatchObject({ title: "Rail", projectIds: [a, c] })
    expect(store.getStack(stack.id)?.instructions).toBeUndefined()
  })

  test("a retry after a partial save adds B once and removes A, and a second retry changes nothing", async () => {
    const dir = await createTempDataDir()
    const store = createTestEventStore(dir)
    await store.initialize()
    const [a, b, c] = await Promise.all(["/tmp/a", "/tmp/b", "/tmp/c"].map(async (p) => (await store.openProject(p, p)).id))
    const stack = await store.createStack("Rail", [a, c])
    await store.addProjectToStack(stack.id, b)

    const edit = { title: "Rail", instructions: "", baseTitle: "Rail", baseInstructions: "", baseProjectIds: [a, c], projectIds: [b, c] }
    await store.updateStack(stack.id, edit)
    await store.updateStack(stack.id, edit)

    expect(store.getStack(stack.id)?.projectIds).toEqual([c, b])
    const replayed = createTestEventStore(dir)
    await replayed.initialize()
    expect(replayed.getStack(stack.id)?.projectIds).toEqual([c, b])
  })

  test("a member another client added while the form was open is kept", async () => {
    const { store, projectIds: [a, b, c, d] } = await buildStoreWithProjects(["/tmp/a", "/tmp/b", "/tmp/c", "/tmp/d"])
    const stack = await store.createStack("Rail", [a, c])
    await store.addProjectToStack(stack.id, d)

    await store.updateStack(stack.id, { title: "Rail", instructions: "", baseTitle: "Rail", baseInstructions: "", baseProjectIds: [a, c], projectIds: [b, c] })

    expect(store.getStack(stack.id)?.projectIds).toEqual([c, d, b])
  })

  test("a stack deleted while the form was open is not recreated", async () => {
    const { store, projectIds: [a, b] } = await buildStoreWithProjects(["/tmp/a", "/tmp/b"])
    const stack = await store.createStack("Rail", [a, b])
    await store.removeStack(stack.id)

    await expect(store.updateStack(stack.id, { title: "Rail", instructions: "", baseTitle: "Rail", baseInstructions: "", baseProjectIds: [a, b], projectIds: [a, b] }))
      .rejects.toThrow(/This stack was deleted after this form opened/u)
    expect(store.listStacks()).toEqual([])
  })

  test("name, instructions and members land together and survive a replay", async () => {
    const dir = await createTempDataDir()
    const store = createTestEventStore(dir)
    await store.initialize()
    const [a, b, c] = await Promise.all(["/tmp/a", "/tmp/b", "/tmp/c"].map(async (p) => (await store.openProject(p, p)).id))
    const stack = await store.createStack("Rail", [a, c])

    await store.updateStack(stack.id, { title: "Release", instructions: "web after api", baseTitle: "Rail", baseInstructions: "", baseProjectIds: [a, c], projectIds: [b, c] })

    const replayed = createTestEventStore(dir)
    await replayed.initialize()
    expect(replayed.getStack(stack.id)).toMatchObject({ title: "Release", instructions: "web after api", projectIds: [c, b] })
  })

  test("an older form that only changes members keeps the name and instructions another client saved meanwhile", async () => {
    const dir = await createTempDataDir()
    const store = createTestEventStore(dir)
    await store.initialize()
    const [a, b, c] = await Promise.all(["/tmp/a", "/tmp/b", "/tmp/c"].map(async (p) => (await store.openProject(p, p)).id))
    const stack = await store.createStack("Rail", [a, c])
    const olderForm = { title: "Rail", instructions: "", baseTitle: "Rail", baseInstructions: "", baseProjectIds: [a, c], projectIds: [b, c] }

    await store.updateStack(stack.id, { title: "Release", instructions: "api before web", baseTitle: "Rail", baseInstructions: "", baseProjectIds: [a, c], projectIds: [a, c] })
    await store.updateStack(stack.id, olderForm)

    expect(store.getStack(stack.id)).toMatchObject({ title: "Release", instructions: "api before web", projectIds: [c, b] })
    const replayed = createTestEventStore(dir)
    await replayed.initialize()
    expect(replayed.getStack(stack.id)).toMatchObject({ title: "Release", instructions: "api before web", projectIds: [c, b] })
  })

  test("a rename or instructions edit that conflicts with one saved meanwhile writes nothing, members included, and retrying it changes nothing", async () => {
    const dir = await createTempDataDir()
    const store = createTestEventStore(dir)
    await store.initialize()
    const [a, b, c] = await Promise.all(["/tmp/a", "/tmp/b", "/tmp/c"].map(async (p) => (await store.openProject(p, p)).id))
    const stack = await store.createStack("Rail", [a, c])
    await store.updateStack(stack.id, { title: "Release", instructions: "api first", baseTitle: "Rail", baseInstructions: "", baseProjectIds: [a, c], projectIds: [a, c] })
    const renaming = { title: "Platform", instructions: "", baseTitle: "Rail", baseInstructions: "", baseProjectIds: [a, c], projectIds: [b, c] }
    const rewording = { title: "Rail", instructions: "web first", baseTitle: "Rail", baseInstructions: "", baseProjectIds: [a, c], projectIds: [b, c] }

    for (const edit of [renaming, renaming, rewording, rewording]) {
      await expect(store.updateStack(stack.id, edit)).rejects.toThrow(/after this form opened\. Nothing was saved/u)
    }

    expect(store.getStack(stack.id)).toMatchObject({ title: "Release", instructions: "api first", projectIds: [a, c] })
    const replayed = createTestEventStore(dir)
    await replayed.initialize()
    expect(replayed.getStack(stack.id)).toMatchObject({ title: "Release", instructions: "api first", projectIds: [a, c] })
  })

  test("the same rename saved by two clients is not a conflict and is written once", async () => {
    const { store, projectIds: [a, c], readLog } = await buildStoreWithProjects(["/tmp/a", "/tmp/c"])
    const stack = await store.createStack("Rail", [a, c])
    const edit = { title: "Release", instructions: "", baseTitle: "Rail", baseInstructions: "", baseProjectIds: [a, c], projectIds: [a, c] }

    await store.updateStack(stack.id, edit)
    const written = readLog("stacks")
    await store.updateStack(stack.id, edit)

    expect(readLog("stacks")).toBe(written)
    expect(store.getStack(stack.id)).toMatchObject({ title: "Release", projectIds: [a, c] })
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
