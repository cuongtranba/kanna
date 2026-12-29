import { deriveChatTasks } from "#shared/chat-tasks/read-model.ts"

import type { ChatAutomationEvent } from "#server/auto-continue/events.ts"
import type { TranscriptEntry } from "#shared/types.ts"
import type { ClaudeSessionState } from "#server/claude-session-state.ts"
import type { LoopCommandDeps } from "#server/claude-loop-commands.ts"
import type { HarnessProfile } from "#shared/harness-profile.ts"


export interface FakeStore {
  events: ChatAutomationEvent[]
  messages: { chatId: string; entry: TranscriptEntry }[]
  chats: Map<string, { id: string; projectId: string }>
  projects: Map<string, { id: string; localPath: string; harness?: HarnessProfile }>
  sessionTokensSet: { chatId: string; provider: string; token: string | null }[]
  getAutoContinueEvents(chatId: string): ChatAutomationEvent[]
  getChat(chatId: string): { id: string; projectId: string } | null
  getProject(projectId: string): { id: string; localPath: string; harness?: HarnessProfile } | null
  setSessionTokenForProvider(chatId: string, provider: "claude", token: string | null): Promise<void>
  appendMessage(chatId: string, entry: TranscriptEntry): Promise<void>
  queuedByChat: Map<string, { id: string }[]>
  subagentRunsByChat: Map<string, Record<string, { status: string }>>
  listAutoContinueChats(): string[]
  getQueuedMessages(chatId: string): readonly { id: string }[]
  getSubagentRuns(chatId: string): Record<string, { status: string }>
}

export function makeStore(overrides: Partial<FakeStore> = {}): FakeStore {
  const store: FakeStore = {
    events: [],
    messages: [],
    chats: new Map([["chat-1", { id: "chat-1", projectId: "proj-1" }]]),
    projects: new Map([["proj-1", { id: "proj-1", localPath: "/repo" }]]),
    sessionTokensSet: [],
    getAutoContinueEvents() {
      return store.events
    },
    getChat(chatId) {
      return store.chats.get(chatId) ?? null
    },
    getProject(projectId) {
      return store.projects.get(projectId) ?? null
    },
    async setSessionTokenForProvider(chatId, provider, token) {
      store.sessionTokensSet.push({ chatId, provider, token })
    },
    async appendMessage(chatId, entry) {
      store.messages.push({ chatId, entry })
    },
    queuedByChat: new Map(),
    subagentRunsByChat: new Map(),
    listAutoContinueChats() {
      return [...store.chats.keys()]
    },
    getQueuedMessages(chatId) {
      return store.queuedByChat.get(chatId) ?? []
    },
    getSubagentRuns(chatId) {
      return store.subagentRunsByChat.get(chatId) ?? {}
    },
    ...overrides,
  }
  return store
}


export function makeDeps(overrides: Partial<LoopCommandDeps> = {}): LoopCommandDeps {
  const store = makeStore()
  const emittedEvents: ChatAutomationEvent[] = []
  const closedSessions: string[] = []

  return {
    store,
    claudeSessions: new Map<string, ClaudeSessionState>(),
    activeTurns: new Map<string, unknown>(),
    startingTurns: new Map<string, unknown>(),
    getChatTaskProjection: (chatId: string) => deriveChatTasks(chatId, []),
    getSubagents: () => [],
    getAppSettingsSnapshot: () => ({}),
    closeClaudeSession: (chatId) => {
      closedSessions.push(chatId)
    },
    now: () => Date.now(),
    emitAutoContinueEvent: async (event) => {
      emittedEvents.push(event)
      store.events.push(event)
    },
    ...overrides,
    pendingTools: overrides.pendingTools ?? { has: () => false },
    hasLiveWorkflow: overrides.hasLiveWorkflow ?? (() => false),
    isLoopArmed: overrides.isLoopArmed ?? ((_chatId: string) => null),
    isChatBusy: overrides.isChatBusy ?? ((_chatId: string) => false),
    isWorktreeOfSameRepo: overrides.isWorktreeOfSameRepo ?? (async () => true),
    currentBranchName: overrides.currentBranchName ?? (async () => "main"),
    runVerifyCommand:
      overrides.runVerifyCommand
      ?? (async () => ({ exitCode: 1, output: "not done", timedOut: false, durationMs: 1 })),
    readOracleScript: overrides.readOracleScript ?? (async () => null),
    writeSubagentReply: overrides.writeSubagentReply ?? (async ({ runId }) => `/data/${runId}.txt`),
  }
}



export function armedLoop(prompt = "ORCHESTRATOR loop prompt") {
  return {
    subagentId: "sub-1",
    prompt,
    armedAt: 1,
    consecutiveFailures: 0,
    verifyCommand: "sh verify.sh",
    workdirAbs: "/repo",
    parallelism: 1,
    timeBudgetMinutes: null,
  }
}
