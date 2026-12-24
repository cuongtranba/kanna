import { describe, expect, test } from "vite-plus/test"
import type { ClientCommand } from "#shared/protocol.ts"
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
  return { root, folder, store, project, agentSends, command, cleanup: () => rmSync(root, { recursive: true, force: true }) }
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
