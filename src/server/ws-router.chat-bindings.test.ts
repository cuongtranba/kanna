import { mkdtemp, mkdir, rm } from "node:fs/promises"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { afterAll, describe, expect, test } from "vite-plus/test"
import { DEFAULT_KEYBINDINGS } from "#shared/types.ts"
import type { KeybindingsSnapshot } from "#shared/types.ts"
import { createWsRouter } from "#server/ws-router.ts"
import { createTestEventStore } from "#server/storage/test-helpers.ts"

async function createTempDataDir(): Promise<string> {
  return `/virtual/chat-bindings-ws-test-${crypto.randomUUID()}`
}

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

const projectRoots: string[] = []

afterAll(async () => {
  await Promise.all(projectRoots.map((root) => rm(root, { recursive: true, force: true })))
})

async function buildRouterWithStore() {
  const store = createTestEventStore(await createTempDataDir())
  await store.initialize()
  const projectRoot = await mkdtemp(join(tmpdir(), "kanna-chat-bindings-ws-"))
  projectRoots.push(projectRoot)
  const projectPaths = ["bound-p1", "bound-p2", "bound-p3"].map((name) => join(projectRoot, name))
  await Promise.all(projectPaths.map((path) => mkdir(path)))
  const p1 = await store.openProject(projectPaths[0] ?? "", "Project 1")
  const p2 = await store.openProject(projectPaths[1] ?? "", "Project 2")
  const p3 = await store.openProject(projectPaths[2] ?? "", "Project 3")

  const router = createWsRouter({
    store,
    agent: {
      getActiveStatuses: () => new Map(),
      getDrainingChatIds: () => new Set(),
            getWaitStartedAtByChatId: () => new Map(),
          } as never,
    terminals: {
      getSnapshot: () => null,
      onEvent: () => () => {},
    } as never,
    keybindings: {
      getSnapshot: () => DEFAULT_KEYBINDINGS_SNAPSHOT,
      onChange: () => () => {},
    } as never,
    refreshDiscovery: async () => [],
    getDiscoveredProjects: () => [],
    machineDisplayName: "Local Machine",
    updateManager: null,
    pushManager: NOOP_PUSH_MANAGER,
  })

  return { store, router, p1, p2, p3 }
}

describe("ws-router chat.create with bound projects", () => {
  test("chat.create persists bindings on the chat", async () => {
    const { store, router, p1, p2 } = await buildRouterWithStore()
    const ws = new FakeWebSocket()
    router.handleOpen(ws as never)

    await router.handleMessage(
      ws as never,
      JSON.stringify({
        v: 1,
        type: "command",
        id: "cmd-chatcreate",
        command: {
          type: "chat.create",
          projectId: p1.id,
          stackBindings: [
            { projectId: p1.id, worktreePath: p1.localPath, role: "primary" },
            { projectId: p2.id, worktreePath: p2.localPath, role: "additional" },
          ],
        },
      })
    )

    const ack = ws.sent[0] as { v: number; type: string; id: string; result: { chatId: string } }
    expect(ack.type).toBe("ack")
    expect(ack.id).toBe("cmd-chatcreate")
    expect(ack.result.chatId).toMatch(/[0-9a-f-]{36}/u)

    const chat = store.getChat(ack.result.chatId)
    expect(chat?.stackBindings).toEqual([
      { projectId: p1.id, worktreePath: p1.localPath, role: "primary" },
      { projectId: p2.id, worktreePath: p2.localPath, role: "additional" },
    ])
  })

  test("chat.create rejects bindings violating invariants (e.g. no primary)", async () => {
    const { router, p1, p2 } = await buildRouterWithStore()
    const ws = new FakeWebSocket()
    router.handleOpen(ws as never)

    await router.handleMessage(
      ws as never,
      JSON.stringify({
        v: 1,
        type: "command",
        id: "cmd-chatcreate-err",
        command: {
          type: "chat.create",
          projectId: p1.id,
          stackBindings: [
            { projectId: p1.id, worktreePath: p1.localPath, role: "additional" },
            { projectId: p2.id, worktreePath: p2.localPath, role: "additional" },
          ],
        },
      })
    )

    const response = ws.sent[0] as { type: string; id: string }
    expect(response.type).toBe("error")
    expect(response.id).toBe("cmd-chatcreate-err")
  })
})
