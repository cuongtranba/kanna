import { describe, expect, test } from "vite-plus/test"
import type { ClientCommand } from "#shared/protocol.ts"
import type { LocalProjectsSnapshot } from "#shared/types.ts"
import { createTestWsRouter, idleAgent, RouterClient } from "#server/test-helpers/ws-router-harness.ts"
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { createTestEventStore } from "#server/storage/test-helpers.ts"


async function buildRouter() {
  const root = mkdtempSync(join(tmpdir(), "kanna-start-guard-"))
  const folder = join(root, "rail")
  mkdirSync(folder)
  const store = createTestEventStore(`/virtual/start-guard-${crypto.randomUUID()}`)
  await store.initialize()
  const project = await store.openProject(folder, "rail")
  const agentSends: unknown[] = []
  const router = createTestWsRouter({
    store,
    terminals: { getSnapshot: () => null, onEvent: () => () => {}, closeByCwd: () => {} } as never,
    agent: {
      ...idleAgent,
      send: async (command: unknown) => {
        agentSends.push(command)
        return { chatId: "never" }
      },
    } as never,
  })
  const ws = new RouterClient(router).open()
  const command = async (id: string, body: ClientCommand) => {
    await ws.command(id, body)
    return ws.sent.find((message): message is { type: string; id: string; message?: string } =>
      typeof message === "object" && message !== null && "id" in message && message.id === id)
  }
  return { root, folder, store, project, agentSends, ws, command, cleanup: () => rmSync(root, { recursive: true, force: true }) }
}

describe("starting a session in a project whose folder is gone", () => {
  test("chat.create is refused with the folder named and creates no chat, then succeeds once the folder is restored", async () => {
    const { folder, store, project, command, cleanup } = await buildRouter()
    try {
      rmSync(folder, { recursive: true })

      const refused = await command("create-1", { type: "chat.create", projectId: project.id })
      expect(refused).toMatchObject({ type: "error", message: `No session can start in rail: ${folder} is missing or is not a folder. Restore the folder and try again.` })
      expect([...store.state.chatsById.values()].filter((chat) => chat.projectId === project.id)).toEqual([])

      mkdirSync(folder)
      expect(await command("create-2", { type: "chat.create", projectId: project.id })).toMatchObject({ type: "ack" })
    } finally {
      cleanup()
    }
  })

  test("a folder replaced by a regular file refuses chat.create and a first message, creates no chat and reaches no agent, and the same project starts once the folder is back", async () => {
    const { folder, store, project, agentSends, command, cleanup } = await buildRouter()
    try {
      rmSync(folder, { recursive: true })
      writeFileSync(folder, "not a folder\n")

      expect(await command("create-1", { type: "chat.create", projectId: project.id })).toMatchObject({ type: "error" })
      expect(await command("send-1", { type: "chat.send", projectId: project.id, content: "Audit the rail headings" })).toMatchObject({ type: "error" })
      expect(store.state.chatsById.size).toBe(0)
      expect(agentSends).toEqual([])

      rmSync(folder)
      mkdirSync(folder)
      const created = await command("create-2", { type: "chat.create", projectId: project.id })
      expect(created).toMatchObject({ type: "ack" })
      expect([...store.state.chatsById.values()].map((chat) => chat.projectId)).toEqual([project.id])
    } finally {
      cleanup()
    }
  })
})


function localProjectsPushes(sent: readonly unknown[], subscriptionId: string): LocalProjectsSnapshot[] {
  return sent.flatMap((message) =>
    isLocalProjectsSnapshot(message) && message.id === subscriptionId ? [message.snapshot.data] : [])
}

function isLocalProjectsSnapshot(message: unknown): message is { id: string; snapshot: { type: "local-projects"; data: LocalProjectsSnapshot } } {
  if (typeof message !== "object" || message === null || !("type" in message) || message.type !== "snapshot") return false
  return "snapshot" in message && typeof message.snapshot === "object" && message.snapshot !== null
    && "type" in message.snapshot && message.snapshot.type === "local-projects"
}

describe("the local-projects topic after project commands", () => {
  test("star, reopen, hide and reopen each re-push local-projects, so a folder that comes back stops being marked missing", async () => {
    const { folder, project, ws, command, cleanup } = await buildRouter()
    try {
      await ws.subscribe("local-1", { type: "local-projects" })
      const entry = () => localProjectsPushes(ws.sent, "local-1").at(-1)?.projects.find((summary) => summary.localPath === folder)
      expect(entry()).toBeDefined()
      expect(entry()?.folderMissing).toBeUndefined()

      rmSync(folder, { recursive: true })
      writeFileSync(folder, "not a folder\n")
      expect(await command("star-1", { type: "project.setStar", projectId: project.id, starred: true })).toMatchObject({ type: "ack" })
      expect(localProjectsPushes(ws.sent, "local-1")).toHaveLength(2)
      expect(entry()?.folderMissing).toBe(true)

      rmSync(folder)
      mkdirSync(folder)
      expect(await command("open-1", { type: "project.open", localPath: folder })).toMatchObject({ type: "ack" })
      expect(localProjectsPushes(ws.sent, "local-1")).toHaveLength(3)
      expect(entry()).toBeDefined()
      expect(entry()?.folderMissing).toBeUndefined()

      expect(await command("remove-1", { type: "project.remove", projectId: project.id })).toMatchObject({ type: "ack" })
      expect(localProjectsPushes(ws.sent, "local-1")).toHaveLength(4)
      expect(entry()).toBeUndefined()

      expect(await command("open-2", { type: "project.open", localPath: folder })).toMatchObject({ type: "ack" })
      expect(localProjectsPushes(ws.sent, "local-1")).toHaveLength(5)
      expect(entry()?.folderMissing).toBeUndefined()
    } finally {
      cleanup()
    }
  })
})
