import { describe, test } from "vite-plus/test"
import { createOfflineCoordinator } from "#server/test-helpers/offline-coordinator.ts"
import { OAuthTokenPool } from "#server/oauth-pool/oauth-token-pool.ts"
import type { HarnessEvent } from "#server/harness-types.ts"
import type { OAuthTokenEntry, SlashCommand, TranscriptEntry } from "#shared/types.ts"
import type { ChatAutomationEvent } from "#server/auto-continue/events.ts"
import { AsyncEventQueue } from "#server/test-helpers/async-event-queue.ts"
import { waitFor } from "#server/test-helpers/wait-for.ts"

function createFakeStore() {
  const chat = {
    id: "chat-1",
    projectId: "project-1",
    title: "New Chat",
    provider: null as "claude" | "codex" | null,
    planMode: false,
    sessionToken: null as string | null,
    sessionTokensByProvider: {} as Partial<Record<"claude" | "codex", string | null>>,
    slashCommands: undefined as SlashCommand[] | undefined,
    pendingForkSessionToken: null as { provider: "claude" | "codex"; token: string } | null,
  }
  const project = { id: "project-1", localPath: "/tmp/project" }
  return {
    chat,
    turnFinishedCount: 0,
    messages: [] as TranscriptEntry[],
    queuedMessages: [] as Array<{
      id: string
      content: string
      attachments: unknown[]
      createdAt: number
      provider?: string
      model?: string
      modelOptions?: unknown
      planMode?: boolean
      autoContinue?: unknown
    }>,
    commandsLoaded: [] as Array<{ chatId: string; commands: SlashCommand[] }>,
    async recordSessionCommandsLoaded(chatId: string, commands: SlashCommand[]) {
      this.commandsLoaded.push({ chatId, commands })
      chat.slashCommands = commands
    },
    requireChat(_chatId: string) { return chat },
    getChat(chatId: string) { return chatId === "chat-1" ? chat : null },
    getProject() { return project },
    getMessages() { return this.messages },
    getLastUserMessageId(_chatId: string) {
      const last = [...this.messages].reverse().find((e) => e.kind === "user_prompt")
      return last?._id ?? null
    },
    getRecentRawEntries(_chatId: string, limit: number) {
      return this.messages.slice(-limit)
    },
    getLatestClaudeCumulativeCostUsd(_chatId: string): number | undefined {
      return undefined
    },
    async setChatProvider(_chatId: string, provider: "claude" | "codex") { chat.provider = provider },
    async setPlanMode(_chatId: string, planMode: boolean) { chat.planMode = planMode },
    async renameChat(_chatId: string, title: string) { chat.title = title },
    async appendMessage(_chatId: string, entry: TranscriptEntry) { this.messages.push(entry) },
    async recordTurnStarted() {},
    async recordTurnFinished() { this.turnFinishedCount += 1 },
    turnFailedCount: 0,
    turnFailures: [] as Array<{ chatId: string; reason: string }>,
    async recordTurnFailed(chatId: string, reason: string) {
      this.turnFailedCount += 1
      this.turnFailures.push({ chatId, reason })
    },
    async recordTurnCancelled() {},
    autoContinueEvents: [] as ChatAutomationEvent[],
    async appendAutoContinueEvent(event: ChatAutomationEvent) { this.autoContinueEvents.push(event) },
    getAutoContinueEvents(chatId: string) { return this.autoContinueEvents.filter((e) => e.chatId === chatId) },
    listAutoContinueChats() { return [...new Set(this.autoContinueEvents.map((e) => e.chatId))] },
    async setSessionToken(_chatId: string, sessionToken: string | null) { chat.sessionToken = sessionToken },
    async setSessionTokenForProvider(_chatId: string, provider: "claude" | "codex", sessionToken: string | null) {
      chat.sessionTokensByProvider = { ...chat.sessionTokensByProvider, [provider]: sessionToken }
      chat.sessionToken = sessionToken
    },
    async setPendingForkSessionToken(_chatId: string, value: { provider: "claude" | "codex"; token: string } | null) {
      chat.pendingForkSessionToken = value
    },
    async createChat() { return chat },
    async forkChat() { return { ...chat, id: "chat-fork-1", title: "Fork", sessionTokensByProvider: {}, pendingForkSessionToken: null } },
    async enqueueMessage(_chatId: string, message: {
      content: string
      attachments?: unknown[]
      provider?: string
      model?: string
      modelOptions?: unknown
      planMode?: boolean
      autoContinue?: unknown
    }) {
      const queuedMessage = {
        id: crypto.randomUUID(),
        content: message.content,
        attachments: message.attachments ?? [],
        createdAt: Date.now(),
        provider: message.provider,
        model: message.model,
        modelOptions: message.modelOptions,
        planMode: message.planMode,
        autoContinue: message.autoContinue,
      }
      this.queuedMessages.push(queuedMessage)
      return queuedMessage
    },
    async setChatModel() {},
    getQueuedMessages() { return [...this.queuedMessages] },
    getQueuedMessage(_chatId: string, queuedMessageId: string) {
      return this.queuedMessages.find((entry) => entry.id === queuedMessageId) ?? null
    },
    async removeQueuedMessage(_chatId: string, queuedMessageId: string) {
      this.queuedMessages = this.queuedMessages.filter((entry) => entry.id !== queuedMessageId)
    },
    subscribeTurnTerminal: () => () => {},
    *runningSubagentRuns() {},
  }
}

function makeToken(id: string, overrides: Partial<OAuthTokenEntry> = {}): OAuthTokenEntry {
  return {
    id,
    label: id,
    token: `sk-ant-oat01-${id}`,
    status: "active",
    limitedUntil: null,
    lastUsedAt: null,
    lastErrorAt: null,
    lastErrorMessage: null,
    addedAt: 0,
    ...overrides,
  }
}

describe("OAuth pool reservation lifetime", () => {
  test("reservation released when turn finishes — another chat can claim the same token", async () => {
    let tokens: OAuthTokenEntry[] = [makeToken("a")]
    const pool = new OAuthTokenPool(
      () => tokens,
      (id, patch) => {
        tokens = tokens.map((t) => (t.id === id ? { ...t, ...patch } : t))
      },
    )

    const events = new AsyncEventQueue<HarnessEvent>()
    const store = createFakeStore()
    const coordinator = createOfflineCoordinator({
      store: store as never,
      onStateChange: () => {},
      startClaudeSession: async () => ({
        provider: "claude",
        stream: events,
        getAccountInfo: async () => null,
        interrupt: async () => {},
        close: () => {},
        closed: Promise.resolve(),
        setModel: async () => {},
        setPermissionMode: async () => {},
        sendPrompt: async () => {
          events.push({
            type: "transcript",
            entry: {
              _id: "result-1",
              createdAt: Date.now(),
              kind: "result",
              subtype: "success",
              isError: false,
              durationMs: 100,
              result: "",
            } as never,
          })
          events.close()
        },
      }),
      oauthPool: pool,
    })

    await coordinator.send({
      type: "chat.send",
      chatId: "chat-1",
      provider: "claude",
      content: "test",
      model: "claude-opus-4-7",
    })

    await waitFor(
      () => store.turnFinishedCount > 0,
      4000,
      "chat-1 turn finished",
    )

    await waitFor(
      () => pool.pickActive("chat-other")?.id === "a",
      4000,
      "reservation released after turn finished",
    )
  }, 10_000)

  test("rotation pin survives turn end — a concurrent chat cannot steal the rotated token", async () => {
    let tokens: OAuthTokenEntry[] = [makeToken("a"), makeToken("b")]
    const pool = new OAuthTokenPool(
      () => tokens,
      (id, patch) => {
        tokens = tokens.map((t) => (t.id === id ? { ...t, ...patch } : t))
      },
    )

    const capturedOauthTokens: Array<string | null> = []
    const resetSeconds = Math.floor((Date.now() + 60 * 60_000) / 1000)
    const store = createFakeStore()
    const coordinator = createOfflineCoordinator({
      store: store as never,
      onStateChange: () => {},
      startClaudeSession: async (args) => {
        capturedOauthTokens.push(args.oauthToken)
        const events = new AsyncEventQueue<HarnessEvent>()
        return {
          provider: "claude",
          stream: events,
          getAccountInfo: async () => null,
          interrupt: async () => {},
          close: () => {},
          closed: Promise.resolve(),
          setModel: async () => {},
          setPermissionMode: async () => {},
          sendPrompt: async () => {
            events.push({
              type: "transcript",
              entry: {
                _id: "result-1",
                createdAt: Date.now(),
                kind: "result",
                subtype: "error",
                isError: true,
                durationMs: 100,
                result: `Claude AI usage limit reached|${resetSeconds}`,
              } as never,
            })
            events.close()
          },
        }
      },
      oauthPool: pool,
    })

    await coordinator.send({
      type: "chat.send",
      chatId: "chat-1",
      provider: "claude",
      content: "test",
      model: "claude-opus-4-7",
    })

    await waitFor(
      () => store.autoContinueEvents.some(
        (e) => e.kind === "auto_continue_accepted" && e.source === "token_rotation",
      ),
      4000,
      "token_rotation auto_continue emitted",
    )

    if (capturedOauthTokens[0] !== "sk-ant-oat01-a") {
      throw new Error(`expected first spawn on token a, got ${capturedOauthTokens[0]}`)
    }

    await waitFor(() => capturedOauthTokens.length >= 1, 2000, "first session settled")

    const stolen = pool.pickActive("chat-other")
    if (stolen !== null) {
      throw new Error(`concurrent chat stole token ${stolen.id} — rotation pin leaked`)
    }

    const owned = pool.pickActive("chat-1")
    if (owned?.id !== "b") {
      throw new Error(`expected chat-1 to still own rotated token b, got ${owned?.id ?? "null"}`)
    }
  }, 10_000)
})
