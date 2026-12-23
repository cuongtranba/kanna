import { describe, expect, test } from "vite-plus/test"
import { realpathSync } from "node:fs"
import { homedir } from "node:os"
import { createOfflineCoordinator } from "#server/test-helpers/offline-coordinator.ts"
import type { HarnessEvent } from "#server/harness-types.ts"
import type { SlashCommand, TranscriptEntry } from "#shared/types.ts"
import type { ChatAutomationEvent } from "#server/auto-continue/events.ts"
import type { WorkflowRegistry } from "#server/workflow-registry.ts"
import { computeWorkflowsDir } from "#server/claude-projects-path.adapter.ts"
import { AsyncEventQueue } from "#server/test-helpers/async-event-queue.ts"
import { waitFor } from "#server/test-helpers/wait-for.ts"

function createFakeStore() {
  const chat = {
    id: "chat-sdk-wf-1",
    projectId: "project-sdk-wf-1",
    title: "New Chat",
    provider: null as "claude" | "codex" | null,
    planMode: false,
    sessionToken: null as string | null,
    sessionTokensByProvider: {} as Partial<Record<"claude" | "codex", string | null>>,
    slashCommands: undefined as SlashCommand[] | undefined,
    pendingForkSessionToken: null as { provider: "claude" | "codex"; token: string } | null,
  }
  const project = { id: "project-sdk-wf-1", localPath: LOCAL_PATH }
  return {
    chat,
    messages: [] as TranscriptEntry[],
    queuedMessages: [] as Array<Record<string, unknown>>,
    commandsLoaded: [] as Array<{ chatId: string; commands: SlashCommand[] }>,
    async recordSessionCommandsLoaded(chatId: string, commands: SlashCommand[]) {
      this.commandsLoaded.push({ chatId, commands })
      chat.slashCommands = commands
    },
    requireChat(chatId: string) {
      expect(chatId).toBe("chat-sdk-wf-1")
      return chat
    },
    getChat(chatId: string) {
      return chatId === "chat-sdk-wf-1" ? chat : null
    },
    getProject(projectId: string) {
      expect(projectId).toBe("project-sdk-wf-1")
      return project
    },
    getMessages() {
      return this.messages
    },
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
    async setChatProvider(_c: string, p: "claude" | "codex") {
      chat.provider = p
    },
    async setPlanMode(_c: string, v: boolean) {
      chat.planMode = v
    },
    async renameChat(_c: string, t: string) {
      chat.title = t
    },
    async appendMessage(_c: string, e: TranscriptEntry) {
      this.messages.push(e)
    },
    async recordTurnStarted() {},
    async recordTurnFinished() {},
    turnFailures: [] as Array<{ chatId: string; reason: string }>,
    async recordTurnFailed(chatId: string, reason: string) {
      this.turnFailures.push({ chatId, reason })
    },
    async recordTurnCancelled() {},
    autoContinueEvents: [] as ChatAutomationEvent[],
    async appendAutoContinueEvent(event: ChatAutomationEvent) {
      this.autoContinueEvents.push(event)
    },
    getAutoContinueEvents(chatId: string) {
      return this.autoContinueEvents.filter((e) => e.chatId === chatId)
    },
    listAutoContinueChats() {
      return [...new Set(this.autoContinueEvents.map((e) => e.chatId))]
    },
    async setSessionToken(_c: string, t: string | null) {
      chat.sessionToken = t
    },
    async setSessionTokenForProvider(_c: string, p: "claude" | "codex", t: string | null) {
      chat.sessionTokensByProvider = { ...chat.sessionTokensByProvider, [p]: t }
      chat.sessionToken = t
    },
    async setPendingForkSessionToken(_c: string, v: { provider: "claude" | "codex"; token: string } | null) {
      chat.pendingForkSessionToken = v
    },
    async createChat() {
      return chat
    },
    async forkChat() {
      const pending = chat.provider
        ? (chat.sessionTokensByProvider[chat.provider] ?? null)
        : null
      return {
        ...chat,
        id: "chat-fork-1",
        title: "Fork: New Chat",
        sessionTokensByProvider: {},
        pendingForkSessionToken:
          pending && chat.provider
            ? { provider: chat.provider, token: pending }
            : chat.pendingForkSessionToken,
      }
    },
    async enqueueMessage(_c: string, m: { content: string }) {
      const q = {
        id: crypto.randomUUID(),
        content: m.content,
        attachments: [],
        createdAt: Date.now(),
      }
      this.queuedMessages.push(q)
      return q
    },
    async setChatModel() {},
    getQueuedMessages() {
      return [...this.queuedMessages]
    },
    getQueuedMessage() {
      return null
    },
    async removeQueuedMessage() {},
    subscribeTurnTerminal: () => () => {},
    *runningSubagentRuns() {},
  }
}

function createFakeWorkflowRegistry(): WorkflowRegistry & {
  registerCalls: Array<{ chatId: string; dir: string }>
  unregisterCalls: string[]
} {
  const registerCalls: Array<{ chatId: string; dir: string }> = []
  const unregisterCalls: string[] = []
  return {
    registerCalls,
    unregisterCalls,
    register(chatId: string, dir: string) {
      registerCalls.push({ chatId, dir })
    },
    unregister(chatId: string) {
      unregisterCalls.push(chatId)
    },
    snapshot() {
      return []
    },
    getRun() {
      return null
    },
    getAgentTranscript() {
      return []
    },
    hasActiveRun() {
      return false
    },
    subscribe() {
      return () => {}
    },
  }
}

const CHAT_ID = "chat-sdk-wf-1"
const SESSION_UUID = "aaaaaaaa-bbbb-cccc-dddd-eeeeeeeeeeee"
const LOCAL_PATH = realpathSync("/tmp")

describe("AgentCoordinator — SDK workflow dir registration", () => {
  test(
    "registers workflows dir when SDK session emits session_token",
    async () => {
      const store = createFakeStore()
      const workflowRegistry = createFakeWorkflowRegistry()

      const events = new AsyncEventQueue<HarnessEvent>()

      const coordinator = createOfflineCoordinator({
        store: store as never,
        onStateChange: () => {},
        workflowRegistry,
        startClaudeSession: async () => {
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
              events.push({ type: "session_token", sessionToken: SESSION_UUID })
            },
          }
        },
        claudeSessionLifecycle: { sweepIntervalMs: 0 },
      })

      await coordinator.send({
        type: "chat.send",
        chatId: CHAT_ID,
        provider: "claude",
        content: "hello",
        model: "claude-sonnet-4-5",
      })

      const expectedDir = computeWorkflowsDir({
        homeDir: homedir(),
        cwd: LOCAL_PATH,
        sessionId: SESSION_UUID,
      })

      await waitFor(
        () => workflowRegistry.registerCalls.length >= 1,
        4000,
        "workflow registry register() called",
      )

      expect(workflowRegistry.registerCalls).toHaveLength(1)
      expect(workflowRegistry.registerCalls[0]!.chatId).toBe(CHAT_ID)
      expect(workflowRegistry.registerCalls[0]!.dir).toBe(expectedDir)
    },
    10_000,
  )

  test(
    "does not call register a second time if session_token is emitted twice",
    async () => {
      const store = createFakeStore()
      const workflowRegistry = createFakeWorkflowRegistry()
      const events = new AsyncEventQueue<HarnessEvent>()

      const coordinator = createOfflineCoordinator({
        store: store as never,
        onStateChange: () => {},
        workflowRegistry,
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
            events.push({ type: "session_token", sessionToken: SESSION_UUID })
            events.push({ type: "session_token", sessionToken: SESSION_UUID })
          },
        }),
        claudeSessionLifecycle: { sweepIntervalMs: 0 },
      })

      await coordinator.send({
        type: "chat.send",
        chatId: CHAT_ID,
        provider: "claude",
        content: "hello",
        model: "claude-sonnet-4-5",
      })

      await waitFor(
        () => workflowRegistry.registerCalls.length >= 1,
        4000,
        "workflow registry register() called at least once",
      )

      await new Promise((r) => setTimeout(r, 50))

      expect(workflowRegistry.registerCalls).toHaveLength(1)
    },
    10_000,
  )
})

describe("claudeToolOptions — Workflow tool", () => {
  test("never denies Workflow, so SDK sessions can launch runs that feed the /workflows page", async () => {
    const { claudeToolOptions } = await import("#server/claude-session-config.ts")
    expect(claudeToolOptions({ pathConfined: false, loopBlocked: [] }).disallowedTools).not.toContain("Workflow")
  })
})
