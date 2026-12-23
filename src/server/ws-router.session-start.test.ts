import { describe, expect, test } from "vite-plus/test"
import { DEFAULT_KEYBINDINGS } from "#shared/types.ts"
import type { KeybindingsSnapshot } from "#shared/types.ts"
import type { ClientCommand } from "#shared/protocol.ts"
import { createWsRouter } from "#server/ws-router.ts"
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { createTestEventStore } from "#server/storage/test-helpers.ts"


class FakeWebSocket {
  readonly sent: unknown[] = []
  readonly data = {
    subscriptions: new Map(),
    protectedDraftChatIds: new Set<string>(),
  }

  send(message: string) {
    this.sent.push(JSON.parse(message))
  }
}

const DEFAULT_KEYBINDINGS_SNAPSHOT: KeybindingsSnapshot = {
  bindings: {
    ...DEFAULT_KEYBINDINGS,
    toggleEmbeddedTerminal: ["cmd+j", "ctrl+`"],
    toggleRightSidebar: ["ctrl+b"],
    openInFinder: ["cmd+alt+f"],
    openInEditor: ["cmd+shift+o"],
    addSplitTerminal: ["cmd+shift+j"],
    jumpToSidebarChat: ["cmd+alt"],
    createChatInCurrentProject: ["cmd+alt+n"],
    openAddProject: ["cmd+alt+o"],
    newStack: ["cmd+alt+w"],
    newStackChat: ["cmd+alt+shift+n"],
    jumpToStacks: ["g s"],
  },
  warning: null,
  filePathDisplay: "~/.kanna/keybindings.json",
}

const NOOP_PUSH_MANAGER = {
  initialize: async () => {},
  observeStatuses: async () => {},
  getConfigSnapshot: () => ({
    vapidPublicKey: "test-key",
    preferences: { globalEnabled: true, mutedProjectPaths: [] },
    devices: [],
  }),
  addSubscription: async () => ({ id: "test-device-id" }),
  removeSubscription: async () => {},
  recordDeviceSeen: async () => {},
  setProjectMute: async () => {},
  setFocusedChat: () => {},
  clearFocus: () => {},
  sendTest: async () => {},
} as never

async function buildRouter() {
  const root = mkdtempSync(join(tmpdir(), "kanna-start-guard-"))
  const folder = join(root, "rail")
  mkdirSync(folder)
  const store = createTestEventStore(`/virtual/start-guard-${crypto.randomUUID()}`)
  await store.initialize()
  const project = await store.openProject(folder, "rail")
  const agentSends: unknown[] = []
  const router = createWsRouter({
    store,
    agent: {
      getActiveStatuses: () => new Map(),
      getDrainingChatIds: () => new Set(),
      getWaitStartedAtByChatId: () => new Map(),
      send: async (command: unknown) => {
        agentSends.push(command)
        return { chatId: "never" }
      },
    } as never,
    terminals: { getSnapshot: () => null, onEvent: () => () => {} } as never,
    keybindings: { getSnapshot: () => DEFAULT_KEYBINDINGS_SNAPSHOT, onChange: () => () => {} } as never,
    refreshDiscovery: async () => [],
    getDiscoveredProjects: () => [],
    machineDisplayName: "Local Machine",
    updateManager: null,
    pushManager: NOOP_PUSH_MANAGER,
  })
  const ws = new FakeWebSocket()
  router.handleOpen(ws as never)
  const command = async (id: string, body: ClientCommand) => {
    await router.handleMessage(ws as never, JSON.stringify({ v: 1, type: "command", id, command: body }))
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

  test("a first message to a new session is refused before it reaches the agent", async () => {
    const { folder, project, agentSends, command, cleanup } = await buildRouter()
    try {
      rmSync(folder, { recursive: true })

      const refused = await command("send-1", { type: "chat.send", projectId: project.id, content: "Audit the rail headings" })

      expect(refused?.type).toBe("error")
      expect(agentSends).toEqual([])
    } finally {
      cleanup()
    }
  })
})
