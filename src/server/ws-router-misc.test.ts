
import { describe, expect, test, vi } from "vite-plus/test"
import type {
  MiscAgentDep,
  MiscCommandDeps,
  MiscSessionShareDep,
  MiscStoreDep,
  MiscTerminalsDep,
} from "#server/ws-router-misc.ts"
import { handleMiscCommand } from "#server/ws-router-misc.ts"
import type { ClientCommand, ServerEnvelope } from "#shared/protocol.ts"


function makeStore(overrides: Partial<MiscStoreDep> = {}): MiscStoreDep {
  return {
    getProject: vi.fn(() => null),
    ...overrides,
  }
}

function makeTerminals(overrides: Partial<MiscTerminalsDep> = {}): MiscTerminalsDep {
  return {
    createTerminal: vi.fn(() => ({
      terminalId: "term-1",
      title: "bash",
      cwd: "/tmp",
      shell: "/bin/bash",
      cols: 80,
      rows: 24,
      scrollback: 1000,
      serializedState: "",
      status: "running" as const,
      exitCode: null,
    })),
    write: vi.fn(() => {}),
    resize: vi.fn(() => {}),
    close: vi.fn(() => {}),
    ...overrides,
  }
}

function makeAgent(overrides: Partial<MiscAgentDep> = {}): MiscAgentDep {
  return {
    enqueue: vi.fn(async () => ({ queuedMessageId: "msg-1" })),
    steer: vi.fn(async () => {}),
    dequeue: vi.fn(async () => {}),
    ...overrides,
  }
}

function makeSessionShare(overrides: Partial<MiscSessionShareDep> = {}): MiscSessionShareDep {
  return {
    mintToken: vi.fn(async () => ({
      ok: true as const,
      data: {
        summary: {
          tokenId: "tok-1",
          chatId: "chat-1",
          createdAt: 0,
          expiresAt: 0,
          url: "https://example.com/share/tok-1",
          revoked: false,
        },
      },
    })),
    revokeToken: vi.fn(async () => ({ ok: true as const, data: { tokenId: "tok-1" } })),
    listSharesForChat: vi.fn(() => []),
    ...overrides,
  }
}

interface TestDeps extends MiscCommandDeps {
  sent: unknown[]
  chatBroadcasts: string[]
  pushSnapshots: string[]
}

function makeDeps(opts: {
  storeOverrides?: Partial<MiscStoreDep>
  terminalsOverrides?: Partial<MiscTerminalsDep>
  agentOverrides?: Partial<MiscAgentDep>
  sessionShare?: MiscSessionShareDep | null
  originHost?: string
} = {}): TestDeps {
  const sent: unknown[] = []
  const chatBroadcasts: string[] = []
  const pushSnapshots: string[] = []

  return {
    store: makeStore(opts.storeOverrides),
    terminals: makeTerminals(opts.terminalsOverrides),
    agent: makeAgent(opts.agentOverrides),
    sessionShare: opts.sessionShare !== undefined ? opts.sessionShare : null,
    getOriginHost: () => opts.originHost ?? "http://localhost:3000",
    send: (envelope: ServerEnvelope) => { sent.push(envelope) },
    broadcastChatAndSidebar: async (chatId) => { chatBroadcasts.push(chatId) },
    pushTerminalSnapshot: (terminalId) => { pushSnapshots.push(terminalId) },
    sent,
    chatBroadcasts,
    pushSnapshots,
  }
}


describe("handleMiscCommand", () => {
  test("returns false for an unrelated command type", async () => {
    const deps = makeDeps()
    const handled = await handleMiscCommand(
      deps,
      { type: "settings.readAppSettings" } as unknown as ClientCommand,
      "r0",
    )
    expect(handled).toBe(false)
    expect(deps.sent).toHaveLength(0)
  })


  test("message.enqueue — calls agent.enqueue, acks with result, broadcasts chat+sidebar", async () => {
    const deps = makeDeps({ agentOverrides: { enqueue: vi.fn(async () => ({ queuedMessageId: "q-1" })) } })
    const cmd: ClientCommand = {
      type: "message.enqueue",
      chatId: "chat-1",
      content: "Hello",
      attachments: [],
    }
    const handled = await handleMiscCommand(deps, cmd, "r1")
    expect(handled).toBe(true)
    expect(deps.agent.enqueue as ReturnType<typeof vi.fn>).toHaveBeenCalledWith(cmd)
    const ack = deps.sent[0] as { type: string; result: unknown }
    expect(ack.type).toBe("ack")
    expect(ack.result).toEqual({ queuedMessageId: "q-1" })
    expect(deps.chatBroadcasts).toContain("chat-1")
  })

  test("message.steer — calls agent.steer, acks, broadcasts chat+sidebar", async () => {
    const deps = makeDeps()
    const cmd: ClientCommand = {
      type: "message.steer",
      chatId: "chat-2",
      queuedMessageId: "q-2",
    }
    const handled = await handleMiscCommand(deps, cmd, "r2")
    expect(handled).toBe(true)
    expect(deps.agent.steer as ReturnType<typeof vi.fn>).toHaveBeenCalledWith(cmd)
    expect((deps.sent[0] as { type: string }).type).toBe("ack")
    expect(deps.chatBroadcasts).toContain("chat-2")
  })

  test("message.dequeue — calls agent.dequeue, acks, broadcasts chat+sidebar", async () => {
    const deps = makeDeps()
    const cmd: ClientCommand = {
      type: "message.dequeue",
      chatId: "chat-3",
      queuedMessageId: "q-3",
    }
    const handled = await handleMiscCommand(deps, cmd, "r3")
    expect(handled).toBe(true)
    expect(deps.agent.dequeue as ReturnType<typeof vi.fn>).toHaveBeenCalledWith(cmd)
    expect((deps.sent[0] as { type: string }).type).toBe("ack")
    expect(deps.chatBroadcasts).toContain("chat-3")
  })


  test("terminal.create — calls createTerminal with project path, acks with snapshot", async () => {
    const deps = makeDeps({
      storeOverrides: {
        getProject: vi.fn(() => ({ localPath: "/home/user/project" })),
      },
    })
    const cmd: ClientCommand = {
      type: "terminal.create",
      projectId: "proj-1",
      terminalId: "term-1",
      cols: 120,
      rows: 40,
      scrollback: 5000,
    }
    const handled = await handleMiscCommand(deps, cmd, "r4")
    expect(handled).toBe(true)
    const createFn = deps.terminals.createTerminal as ReturnType<typeof vi.fn>
    expect(createFn).toHaveBeenCalledWith({
      projectPath: "/home/user/project",
      terminalId: "term-1",
      cols: 120,
      rows: 40,
      scrollback: 5000,
    })
    const ack = deps.sent[0] as { type: string; result: unknown }
    expect(ack.type).toBe("ack")
    expect(ack.result).toBeDefined()
  })

  test("terminal.create — throws when project not found", async () => {
    const deps = makeDeps({ storeOverrides: { getProject: vi.fn(() => null) } })
    const cmd: ClientCommand = {
      type: "terminal.create",
      projectId: "missing",
      terminalId: "term-x",
      cols: 80,
      rows: 24,
      scrollback: 1000,
    }
    await expect(handleMiscCommand(deps, cmd, "r5")).rejects.toThrow("Project not found")
  })

  test("terminal.input — calls terminals.write, acks", async () => {
    const deps = makeDeps()
    const cmd: ClientCommand = { type: "terminal.input", terminalId: "term-1", data: "ls\r" }
    const handled = await handleMiscCommand(deps, cmd, "r6")
    expect(handled).toBe(true)
    expect(deps.terminals.write as ReturnType<typeof vi.fn>).toHaveBeenCalledWith("term-1", "ls\r")
    expect((deps.sent[0] as { type: string }).type).toBe("ack")
  })

  test("terminal.resize — calls terminals.resize, acks", async () => {
    const deps = makeDeps()
    const cmd: ClientCommand = { type: "terminal.resize", terminalId: "term-1", cols: 200, rows: 50 }
    const handled = await handleMiscCommand(deps, cmd, "r7")
    expect(handled).toBe(true)
    expect(deps.terminals.resize as ReturnType<typeof vi.fn>).toHaveBeenCalledWith("term-1", 200, 50)
    expect((deps.sent[0] as { type: string }).type).toBe("ack")
  })

  test("terminal.close — calls terminals.close, acks, then pushes terminal snapshot", async () => {
    const deps = makeDeps()
    const cmd: ClientCommand = { type: "terminal.close", terminalId: "term-2" }
    const handled = await handleMiscCommand(deps, cmd, "r8")
    expect(handled).toBe(true)
    expect(deps.terminals.close as ReturnType<typeof vi.fn>).toHaveBeenCalledWith("term-2")
    expect((deps.sent[0] as { type: string }).type).toBe("ack")
    expect(deps.pushSnapshots).toContain("term-2")
  })



  test("share.mint — mints token, acks with ok result when service available", async () => {
    const shareService = makeSessionShare()
    const deps = makeDeps({ sessionShare: shareService })
    const cmd: ClientCommand = {
      type: "share.mint",
      payload: { chatId: "chat-share-1", ttlHours: 3600 },
    }
    const handled = await handleMiscCommand(deps, cmd, "r16")
    expect(handled).toBe(true)
    expect(shareService.mintToken as ReturnType<typeof vi.fn>).toHaveBeenCalledWith(
      { chatId: "chat-share-1", ttlHours: 3600 },
      "http://localhost:3000",
    )
    const ack = deps.sent[0] as { type: string; result: { ok: boolean; kind?: string } }
    expect(ack.result.ok).toBe(true)
    expect(ack.result.kind).toBe("mint")
  })

  test("share.mint — acks with unavailable error when no sessionShare", async () => {
    const deps = makeDeps({ sessionShare: null })
    const cmd: ClientCommand = { type: "share.mint", payload: { chatId: "c-1", ttlHours: 60 } }
    const handled = await handleMiscCommand(deps, cmd, "r17")
    expect(handled).toBe(true)
    const ack = deps.sent[0] as { type: string; result: { ok: boolean; error?: unknown } }
    expect(ack.result.ok).toBe(false)
    expect(ack.result.error).toBeDefined()
  })

  test("share.revoke — revokes the requested share link and leaves the others live", async () => {
    const liveTokenIds = new Set(["tok-keep", "tok-revoke"])
    const shareService = makeSessionShare({
      revokeToken: async ({ tokenId }) => liveTokenIds.delete(tokenId)
        ? { ok: true, data: { tokenId } }
        : { ok: false, error: { kind: "not_found" } },
    })
    const deps = makeDeps({ sessionShare: shareService })
    const cmd: ClientCommand = { type: "share.revoke", payload: { tokenId: "tok-revoke" } }
    const handled = await handleMiscCommand(deps, cmd, "r18")
    expect(handled).toBe(true)
    expect([...liveTokenIds]).toEqual(["tok-keep"])
    const ack = deps.sent[0] as { result: unknown }
    expect(ack.result).toEqual({ ok: true, kind: "revoke", data: { tokenId: "tok-revoke" } })
  })

  test("share.revoke — acks with not_found error when no sessionShare", async () => {
    const deps = makeDeps({ sessionShare: null })
    const cmd: ClientCommand = { type: "share.revoke", payload: { tokenId: "tok-x" } }
    const handled = await handleMiscCommand(deps, cmd, "r19")
    expect(handled).toBe(true)
    const ack = deps.sent[0] as { type: string; result: { ok: boolean } }
    expect(ack.result.ok).toBe(false)
  })

  test("share.list — lists shares for chat when service available", async () => {
    const shareService = makeSessionShare({ listSharesForChat: vi.fn(() => [{ tokenId: "t-1", chatId: "chat-s", createdAt: 0, expiresAt: 0, url: "https://u", revoked: false }]) })
    const deps = makeDeps({ sessionShare: shareService, originHost: "https://myapp.com" })
    const cmd: ClientCommand = { type: "share.list", payload: { chatId: "chat-s" } }
    const handled = await handleMiscCommand(deps, cmd, "r20")
    expect(handled).toBe(true)
    expect(shareService.listSharesForChat as ReturnType<typeof vi.fn>).toHaveBeenCalledWith("chat-s", "https://myapp.com")
    const ack = deps.sent[0] as { type: string; result: { ok: boolean; kind: string; data: { shares: unknown[] } } }
    expect(ack.result.ok).toBe(true)
    expect(ack.result.kind).toBe("list")
    expect(ack.result.data.shares).toHaveLength(1)
  })

  test("share.list — acks with empty shares when no sessionShare", async () => {
    const deps = makeDeps({ sessionShare: null })
    const cmd: ClientCommand = { type: "share.list", payload: { chatId: "chat-empty" } }
    const handled = await handleMiscCommand(deps, cmd, "r21")
    expect(handled).toBe(true)
    const ack = deps.sent[0] as { type: string; result: { ok: boolean; data: { shares: unknown[] } } }
    expect(ack.result.ok).toBe(true)
    expect(ack.result.data.shares).toHaveLength(0)
  })
})
