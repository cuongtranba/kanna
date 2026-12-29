import { expect } from "vite-plus/test"
import { deriveChatTasks } from "#shared/chat-tasks/read-model.ts"
import { getLatestContextWindowUsage } from "#server/proactive-compact.ts"
import type { SlashCommand, TranscriptEntry } from "#shared/types.ts"
import type { ChatAutomationEvent } from "#server/auto-continue/events.ts"

export function createFakeStore() {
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
    compactFailureCount: 0,
  }
  const project = {
    id: "project-1",
    localPath: "/tmp/project",
  }
  return {
    chat,
    turnFinishedCount: 0,
    messages: [] as TranscriptEntry[],
    queuedMessages: [] as any[],
    commandsLoaded: [] as Array<{ chatId: string; commands: SlashCommand[] }>,
    async recordSessionCommandsLoaded(chatId: string, commands: SlashCommand[]) {
      this.commandsLoaded.push({ chatId, commands })
      chat.slashCommands = commands
    },
    requireChat(chatId: string) {
      expect(chatId).toBe("chat-1")
      return chat
    },
    getChat(chatId: string) {
      if (chatId !== "chat-1") return null
      return chat
    },
    getProject(projectId: string) {
      expect(projectId).toBe("project-1")
      return project
    },
    getMessages() {
      return this.messages
    },
    getLatestContextWindowUsage() {
      return getLatestContextWindowUsage(this.messages)
    },
    async setChatModel() {},
    getChatTasks(chatId: string) {
      return deriveChatTasks(chatId, [])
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
    async setChatProvider(_chatId: string, provider: "claude" | "codex") {
      chat.provider = provider
    },
    async setCloudRun() {},
    async setPlanMode(_chatId: string, planMode: boolean) {
      chat.planMode = planMode
    },
    async setCompactFailureCount(_chatId: string, count: number) {
      chat.compactFailureCount = count
    },
    async renameChat(_chatId: string, title: string) {
      chat.title = title
    },
    async appendMessage(_chatId: string, entry: TranscriptEntry) {
      this.messages.push(entry)
    },
    async recordTurnStarted() {},
    async recordTurnFinished() {
      this.turnFinishedCount += 1
    },
    turnFailedCount: 0,
    turnFailures: [] as Array<{ chatId: string; reason: string }>,
    async recordTurnFailed(chatId: string, reason: string) {
      this.turnFailedCount += 1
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
    async setSessionToken(_chatId: string, sessionToken: string | null) {
      chat.sessionToken = sessionToken
    },
    async setSessionTokenForProvider(_chatId: string, provider: "claude" | "codex", sessionToken: string | null) {
      chat.sessionTokensByProvider = { ...chat.sessionTokensByProvider, [provider]: sessionToken }
      chat.sessionToken = sessionToken
    },
    async setPendingForkSessionToken(_chatId: string, value: { provider: "claude" | "codex"; token: string } | null) {
      chat.pendingForkSessionToken = value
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
        pendingForkSessionToken: pending && chat.provider
          ? { provider: chat.provider, token: pending }
          : chat.pendingForkSessionToken,
      }
    },
    async enqueueMessage(_chatId: string, message: any) {
      const queuedMessage = {
        id: message.id ?? crypto.randomUUID(),
        content: message.content,
        attachments: message.attachments ?? [],
        createdAt: message.createdAt ?? Date.now(),
        provider: message.provider,
        model: message.model,
        modelOptions: message.modelOptions,
        planMode: message.planMode,
        autoContinue: message.autoContinue,
      }
      this.queuedMessages.push(queuedMessage)
      return queuedMessage
    },
    getQueuedMessages() {
      return [...this.queuedMessages]
    },
    getQueuedMessage(_chatId: string, queuedMessageId: string) {
      return this.queuedMessages.find((entry) => entry.id === queuedMessageId) ?? null
    },
    async removeQueuedMessage(_chatId: string, queuedMessageId: string) {
      this.queuedMessages = this.queuedMessages.filter((entry) => entry.id !== queuedMessageId)
    },
    chatToolEvents: [] as any[],
    appendChatToolEvent(event: any) {
      this.chatToolEvents.push(event)
    },
    subagentEvents: [] as any[],
    subagentRuns: new Map<string, any>(),
    async appendSubagentEvent(event: any) {
      this.subagentEvents.push(event)
      const map = this.subagentRuns
      switch (event.type) {
        case "subagent_run_started":
          map.set(event.runId, {
            runId: event.runId,
            chatId: event.chatId,
            subagentId: event.subagentId,
            subagentName: event.subagentName,
            provider: event.provider,
            model: event.model,
            status: "running",
            parentUserMessageId: event.parentUserMessageId,
            parentRunId: event.parentRunId,
            depth: event.depth,
            startedAt: event.timestamp,
            finishedAt: null,
            finalText: null,
            error: null,
            usage: null,
          })
          break
        case "subagent_message_delta": {
          const run = map.get(event.runId)
          if (run) run.finalText = (run.finalText ?? "") + event.content
          break
        }
        case "subagent_run_completed": {
          const run = map.get(event.runId)
          if (run) {
            run.status = "completed"
            run.finishedAt = event.timestamp
            run.finalText = event.finalContent
            run.usage = event.usage ?? null
          }
          break
        }
        case "subagent_run_failed": {
          const run = map.get(event.runId)
          if (run) {
            run.status = "failed"
            run.finishedAt = event.timestamp
            run.error = event.error
          }
          break
        }
        case "subagent_run_cancelled": {
          const run = map.get(event.runId)
          if (run) {
            run.status = "cancelled"
            run.finishedAt = event.timestamp
          }
          break
        }
      }
    },
    getSubagentRuns() {
      return Object.fromEntries(this.subagentRuns.entries())
    },
    subscribeTurnTerminal: () => () => {},
    *runningSubagentRuns() {
    },
  }
}
