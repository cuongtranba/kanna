import type { ClaudeSessionHandle } from "#server/harness-types.ts"
import { ClaudeSessionState, type ActiveTurn, type ClaudeSessionStateInit } from "#server/claude-session-state.ts"

export function makeFakeHandle(overrides: Partial<ClaudeSessionHandle> = {}): ClaudeSessionHandle {
  return {
    provider: "claude",
    stream: (async function* () {})(),
    interrupt: async () => {},
    close: () => {},
    closed: Promise.resolve(),
    sendPrompt: async () => {},
    setModel: async () => {},
    setPermissionMode: async () => {},
    ...overrides,
  }
}

export function makeSession(overrides: Partial<ClaudeSessionStateInit> = {}): ClaudeSessionState {
  return new ClaudeSessionState({
    id: "sess-1",
    chatId: "chat-1",
    session: makeFakeHandle(),
    localPath: "/tmp/project",
    model: "claude-opus-4",
    planMode: false,
    lastUsedAt: Date.now(),
    ...overrides,
  })
}

export function makeActiveTurn(overrides: Partial<ActiveTurn> = {}): ActiveTurn {
  return {
    chatId: "chat-1",
    provider: "claude",
    turn: makeFakeHandle(),
    startedAt: Date.now(),
    model: "claude-opus-4",
    planMode: false,
    status: "running",
    postToolFollowUp: null,
    hasFinalResult: false,
    cancelRequested: false,
    cancelRecorded: false,
    waitStartedAt: null,
    userMessageId: null,
    ...overrides,
  }
}
