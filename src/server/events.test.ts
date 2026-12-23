import { describe, expect, test } from "vite-plus/test"
import { createEmptyState, resetStoreState, type StoreState } from "#server/events.ts"

function populatedState(): StoreState {
  const state = createEmptyState()
  state.projectsById.set("p1", { id: "p1", localPath: "/repo", title: "Repo", createdAt: 1, updatedAt: 1 })
  state.projectIdsByPath.set("/repo", "p1")
  state.chatsById.set("c1", {
    id: "c1",
    projectId: "p1",
    title: "Chat",
    createdAt: 1,
    updatedAt: 1,
    unread: false,
    provider: null,
    planMode: false,
    sessionTokensByProvider: {},
    sourceHash: null,
    lastTurnOutcome: null,
  })
  state.queuedMessagesByChatId.set("c1", [])
  state.autoContinueEventsByChatId.set("c1", [])
  state.chatTimingsByChatId.set("c1", {
    status: "idle",
    stateEnteredAt: 1,
    activeSessionStartedAt: 1,
    lastTurnStartedAt: null,
    lastTurnDurationMs: null,
    cumulativeMs: { idle: 0, starting: 0, running: 0, failed: 0 },
  })
  state.stacksById.set("s1", { id: "s1", title: "Stack", projectIds: ["p1"], createdAt: 1, updatedAt: 1 })
  state.subagentRunsByChatId.set("c1", new Map())
  state.chatTasksByChatId.set("c1", [])
  state.toolRequestsById.set("r1", {
    id: "r1",
    chatId: "c1",
    sessionId: "session",
    toolUseId: "tool",
    toolName: "ask_user_question",
    arguments: {},
    canonicalArgsHash: "hash",
    policyVerdict: "ask",
    status: "pending",
    createdAt: 1,
    expiresAt: 2,
  })
  state.pendingChatToolsByChatId.set("c1", new Map())
  return state
}

function mapSizes(state: StoreState): Record<string, number> {
  const { sidebarProjectOrder: _order, ...maps } = state
  return Object.fromEntries(Object.entries(maps).map(([name, map]) => [name, map.size]))
}

describe("resetStoreState", () => {
  test("clears every map and replaces the sidebar order instead of truncating the held array", () => {
    const state = populatedState()
    const heldOrder = ["p1", "p2"]
    state.sidebarProjectOrder = heldOrder
    const filled = mapSizes(state)
    expect(Object.entries(filled).filter(([, size]) => size !== 1)).toEqual([])

    resetStoreState(state)

    expect(state.sidebarProjectOrder).toEqual([])
    expect(state.sidebarProjectOrder).not.toBe(heldOrder)
    expect(heldOrder).toEqual(["p1", "p2"])
    expect(Object.entries(mapSizes(state)).filter(([, size]) => size !== 0)).toEqual([])
  })
})
