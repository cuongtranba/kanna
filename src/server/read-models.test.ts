import { describe, expect, test } from "vite-plus/test"
import { canForkChat, computeChatActivity, deriveChatSnapshot, deriveLocalProjectsSnapshot, deriveSidebarData, deriveTimings, stackSummaries } from "#server/read-models.ts"
import type { ComputeChatActivityDeps } from "#server/read-models.ts"
import type { ChatAutomationEvent } from "#server/auto-continue/events.ts"
import type { ChatRecord } from "#server/events.ts"
import { createEmptyState } from "#server/events.ts"
import type { AgentProvider, TranscriptEntry } from "#shared/types.ts"
import { SUBAGENT_RECENT_ENTRY_LIMIT, type SubagentRunSnapshot } from "#shared/subagent-types.ts"

describe("read models", () => {
  test("include provider data in sidebar rows", () => {
    const state = createEmptyState()
    state.projectsById.set("project-1", {
      id: "project-1",
      localPath: "/tmp/project",
      title: "Project",
      createdAt: 1,
      updatedAt: 1,
    })
    state.projectIdsByPath.set("/tmp/project", "project-1")
    state.chatsById.set("chat-1", {
      id: "chat-1",
      projectId: "project-1",
      title: "Chat",
      createdAt: 1,
      updatedAt: 1,
      unread: true,
      provider: "codex",
      planMode: false,
      sessionTokensByProvider: { codex: "thread-1" },
      sourceHash: null,
      lastTurnOutcome: null,
    })

    const sidebar = deriveSidebarData(state, { nowMs: 1_000_000 })
    expect(sidebar.projectGroups[0]?.chats[0]?.provider).toBe("codex")
    expect(sidebar.projectGroups[0]?.chats[0]?.unread).toBe(true)
    expect(sidebar.projectGroups[0]?.chats[0]?.canFork).toBe(true)
    expect(sidebar.projectGroups[0]?.previewChats.map((chat) => chat.chatId)).toEqual(["chat-1"])
    expect(sidebar.projectGroups[0]?.olderChats).toEqual([])
    expect(sidebar.projectGroups[0]?.defaultCollapsed).toBe(false)
  })

  test("a worktree session's sidebar row names its own checkout while a main-checkout session's row does not", () => {
    const state = createEmptyState()
    state.projectsById.set("project-1", { id: "project-1", localPath: "/tmp/project", title: "Project", createdAt: 1, updatedAt: 1 })
    state.projectIdsByPath.set("/tmp/project", "project-1")
    const chat = (id: string, extra: Partial<ChatRecord>): ChatRecord => ({
      id, projectId: "project-1", title: id, createdAt: 1, updatedAt: 1, unread: false, provider: "claude", planMode: false,
      sessionTokensByProvider: {}, sourceHash: null, lastTurnOutcome: null, ...extra,
    })
    state.chatsById.set("on-main", chat("on-main", {}))
    state.chatsById.set("on-worktree", chat("on-worktree", { stackBindings: [{ projectId: "project-1", worktreePath: "/tmp/project-wt/feature-x", role: "primary" }] }))

    const rows = deriveSidebarData(state, { nowMs: 1_000_000 }).projectGroups[0]?.chats ?? []
    const byId = new Map(rows.map((row) => [row.chatId, row]))
    expect(byId.get("on-worktree")?.checkoutPath).toBe("/tmp/project-wt/feature-x")
    expect(byId.get("on-worktree")?.localPath).toBe("/tmp/project")
    expect(byId.get("on-main")?.checkoutPath).toBeUndefined()
  })

  test("keeps archived chats out of the main sidebar rows", () => {
    const state = createEmptyState()
    state.projectsById.set("project-1", {
      id: "project-1",
      localPath: "/tmp/project",
      title: "Project",
      createdAt: 1,
      updatedAt: 1,
    })
    state.projectIdsByPath.set("/tmp/project", "project-1")
    state.chatsById.set("chat-active", {
      id: "chat-active",
      projectId: "project-1",
      title: "Active",
      createdAt: 1,
      updatedAt: 1,
      unread: false,
      provider: null,
      planMode: false,
      sessionTokensByProvider: {},
      sourceHash: null,
      lastTurnOutcome: null,
    })
    state.chatsById.set("chat-archived", {
      id: "chat-archived",
      projectId: "project-1",
      title: "Archived",
      createdAt: 2,
      updatedAt: 3,
      archivedAt: 3,
      unread: false,
      provider: null,
      planMode: false,
      sessionTokensByProvider: {},
      sourceHash: null,
      lastTurnOutcome: null,
    })

    const sidebar = deriveSidebarData(state, { nowMs: 1_000_000 })

    expect(sidebar.projectGroups[0]?.chats.map((chat) => chat.chatId)).toEqual(["chat-active"])
    expect(sidebar.projectGroups[0]?.archivedChats?.map((chat) => chat.chatId)).toEqual(["chat-archived"])
  })

  test("includes available providers in chat snapshots", () => {
    const state = createEmptyState()
    state.projectsById.set("project-1", {
      id: "project-1",
      localPath: "/tmp/project",
      title: "Project",
      createdAt: 1,
      updatedAt: 1,
    })
    state.projectIdsByPath.set("/tmp/project", "project-1")
    state.chatsById.set("chat-1", {
      id: "chat-1",
      projectId: "project-1",
      title: "Chat",
      createdAt: 1,
      updatedAt: 1,
      unread: false,
      provider: "claude",
      planMode: true,
      sessionTokensByProvider: { claude: "session-1" },
      sourceHash: null,
      lastTurnOutcome: null,
    })
    state.queuedMessagesByChatId.set("chat-1", [{
      id: "queued-1",
      content: "follow up",
      attachments: [],
      createdAt: 2,
      provider: "claude",
      model: "claude-sonnet-4-6",
      planMode: true,
    }])

    const chat = deriveChatSnapshot(state, "chat-1", {
      getMessages: () => ({
        messages: [],
        history: {
          hasOlder: false,
          olderCursor: null,
          recentLimit: 200,
        },
      }),
      getTunnelEvents: () => [],
    })
    expect(chat?.runtime.provider).toBe("claude")
    expect(chat?.queuedMessages.map((message) => message.content)).toEqual(["follow up"])
    expect(chat?.history.recentLimit).toBe(200)
    expect(chat?.availableProviders.length).toBeGreaterThan(1)
    expect(chat?.availableProviders.find((provider) => provider.id === "codex")?.models.map((model) => model.id)).toEqual([
      "gpt-5.5",
      "gpt-5.4",
      "gpt-5.3-codex",
      "gpt-5.3-codex-spark",
    ])
    expect(chat?.runtime.backgroundTasks).toEqual([])
  })

  test("threads live background tasks onto the chat runtime", () => {
    const state = createEmptyState()
    state.projectsById.set("project-1", {
      id: "project-1",
      localPath: "/tmp/project",
      title: "Project",
      createdAt: 1,
      updatedAt: 1,
    })
    state.chatsById.set("chat-1", {
      id: "chat-1",
      projectId: "project-1",
      title: "Chat",
      createdAt: 1,
      updatedAt: 1,
      unread: false,
      provider: "claude",
      planMode: false,
      sessionTokensByProvider: {},
      sourceHash: null,
      lastTurnOutcome: null,
    })

    const tasks = [
      { id: "bsh42", taskType: "local_bash", description: "CI watch", startedAt: 100, hasOutput: false },
    ]
    const chat = deriveChatSnapshot(
      state,
      "chat-1",
      {
        getMessages: () => ({
          messages: [],
          history: { hasOlder: false, olderCursor: null, recentLimit: 200 },
        }),
        getTunnelEvents: () => [],
      },
      { backgroundTasksByChatId: new Map([["chat-1", tasks]]) },
    )
    expect(chat?.runtime.backgroundTasks).toEqual(tasks)
  })

  describe("background subagent runs", () => {
    function stateWithRuns(runs: { runId: string; status: string; parentRunId: string | null; startedAt: number; label: string | null }[]) {
      const state = createEmptyState()
      state.projectsById.set("project-1", {
        id: "project-1", localPath: "/tmp/project", title: "Project", createdAt: 1, updatedAt: 1,
      })
      state.chatsById.set("chat-1", {
        id: "chat-1", projectId: "project-1", title: "Chat", createdAt: 1, updatedAt: 1,
        unread: false, provider: "claude", planMode: false,
        sessionTokensByProvider: {}, sourceHash: null, lastTurnOutcome: null,
      })
      state.subagentRunsByChatId.set("chat-1", new Map(runs.map((run) => [
        run.runId,
        {
          runId: run.runId, chatId: "chat-1", subagentId: "s1", subagentName: "researcher", label: run.label,
          provider: "claude", model: "m", status: run.status, parentUserMessageId: "u1", parentRunId: run.parentRunId,
          depth: 0, startedAt: run.startedAt, finishedAt: null, finalText: null, error: null,
          usage: null, entries: [], pendingTool: null,
        },
      ])) as never)
      return state
    }

    function snapshotOf(state: ReturnType<typeof stateWithRuns>, sdkTasks: { id: string; taskType: string; description: string; startedAt: number; hasOutput: boolean }[]) {
      return deriveChatSnapshot(state, "chat-1", { getMessages: () => ({ messages: [], history: { hasOlder: false, olderCursor: null, recentLimit: 200 } }), getTunnelEvents: () => [] }, { backgroundTasksByChatId: new Map([["chat-1", sdkTasks]]) })
    }

    test("runtime.backgroundTasks lists a running top-level subagent run after the SDK tasks", () => {
      const sdkTask = { id: "bsh42", taskType: "local_bash", description: "CI watch", startedAt: 100, hasOutput: false }
      const state = stateWithRuns([
        { runId: "run-1", status: "running", parentRunId: null, startedAt: 200, label: "Survey the repo" },
      ])
      expect(snapshotOf(state, [sdkTask])?.runtime.backgroundTasks).toEqual([
        sdkTask,
        { id: "run-1", taskType: "subagent", description: "Survey the repo", startedAt: 200, hasOutput: false },
      ])
    })

    test("a settled run and a child run are not background tasks", () => {
      const state = stateWithRuns([
        { runId: "run-done", status: "completed", parentRunId: null, startedAt: 100, label: null },
        { runId: "run-child", status: "running", parentRunId: "other", startedAt: 150, label: null },
      ])
      expect(snapshotOf(state, [])?.runtime.backgroundTasks).toEqual([])
    })
  })

  test("prefers saved project metadata over discovered entries for the same path", () => {
    const state = createEmptyState()
    state.projectsById.set("project-1", {
      id: "project-1",
      localPath: "/tmp/project",
      title: "Saved Project",
      createdAt: 1,
      updatedAt: 50,
    })
    state.projectIdsByPath.set("/tmp/project", "project-1")
    state.chatsById.set("chat-1", {
      id: "chat-1",
      projectId: "project-1",
      title: "Chat",
      createdAt: 1,
      updatedAt: 75,
      unread: false,
      provider: "codex",
      planMode: false,
      sessionTokensByProvider: {},
      sourceHash: null,
      lastMessageAt: 100,
      lastTurnOutcome: null,
    })

    const snapshot = deriveLocalProjectsSnapshot(state, [
      {
        localPath: "/tmp/project",
        title: "Discovered Project",
        modifiedAt: 10,
      },
    ], "Local Machine", "/Users/test", (localPath) => localPath)

    expect(snapshot.projects).toEqual([
      {
        localPath: "/tmp/project",
        title: "Saved Project",
        source: "saved",
        lastOpenedAt: 100,
        chatCount: 1,
      },
    ])
  })

  test("a saved or discovered project whose folder no longer exists is marked folder missing, and one whose folder exists is not", () => {
    const state = createEmptyState()
    for (const [id, localPath] of [["project-gone", "/tmp/gone"], ["project-here", "/tmp/here"]]) {
      state.projectsById.set(id, { id, localPath, title: id, createdAt: 1, updatedAt: 1 })
      state.projectIdsByPath.set(localPath, id)
    }
    const existing = new Set(["/tmp/here", "/tmp/found"])

    const snapshot = deriveLocalProjectsSnapshot(state, [
      { localPath: "/tmp/found", title: "found", modifiedAt: 1 },
      { localPath: "/tmp/stale", title: "stale", modifiedAt: 1 },
    ], "Local Machine", "/Users/test", (localPath) => (existing.has(localPath) ? localPath : null))

    const missing = Object.fromEntries(snapshot.projects.map((project) => [project.localPath, project.folderMissing === true]))
    expect(missing).toEqual({ "/tmp/gone": true, "/tmp/here": false, "/tmp/found": false, "/tmp/stale": true })
  })

  test("a saved project opened through a symlink and the same folder discovered by its real path are one Saved entry, while a sibling worktree stays its own", () => {
    const state = createEmptyState()
    state.projectsById.set("project-alias", { id: "project-alias", localPath: "/tmp/work/app", title: "app", createdAt: 1, updatedAt: 1 })
    state.projectIdsByPath.set("/tmp/work/app", "project-alias")
    const realPaths = new Map([
      ["/tmp/work/app", "/private/tmp/work/app"],
      ["/private/tmp/work/app", "/private/tmp/work/app"],
      ["/private/tmp/work/app-feature", "/private/tmp/work/app-feature"],
    ])

    const snapshot = deriveLocalProjectsSnapshot(state, [
      { localPath: "/private/tmp/work/app", title: "app", modifiedAt: 1 },
      { localPath: "/private/tmp/work/app-feature", title: "app-feature", modifiedAt: 1 },
    ], "Local Machine", "/Users/test", (localPath) => realPaths.get(localPath) ?? null)

    expect(snapshot.projects.map((project) => [project.localPath, project.source]).sort()).toEqual([
      ["/private/tmp/work/app-feature", "discovered"],
      ["/tmp/work/app", "saved"],
    ])
  })

  test("orders sidebar chats by user-visible activity instead of internal updatedAt churn", () => {
    const state = createEmptyState()
    state.projectsById.set("project-1", {
      id: "project-1",
      localPath: "/tmp/project",
      title: "Project",
      createdAt: 1,
      updatedAt: 1,
    })
    state.projectIdsByPath.set("/tmp/project", "project-1")
    state.chatsById.set("chat-old", {
      id: "chat-old",
      projectId: "project-1",
      title: "Older user activity",
      createdAt: 10,
      updatedAt: 500,
      unread: false,
      provider: "claude",
      planMode: false,
      sessionTokensByProvider: {},
      sourceHash: null,
      lastMessageAt: 100,
      lastTurnOutcome: null,
    })
    state.chatsById.set("chat-new", {
      id: "chat-new",
      projectId: "project-1",
      title: "Newer user activity",
      createdAt: 20,
      updatedAt: 50,
      unread: false,
      provider: "claude",
      planMode: false,
      sessionTokensByProvider: {},
      sourceHash: null,
      lastMessageAt: 200,
      lastTurnOutcome: null,
    })

    const sidebar = deriveSidebarData(state)
    expect(sidebar.projectGroups[0]?.chats.map((chat) => chat.chatId)).toEqual(["chat-new", "chat-old"])
  })

  test("honors persisted project order before fallback updated-at ordering", () => {
    const state = createEmptyState()
    state.projectsById.set("project-1", {
      id: "project-1",
      localPath: "/tmp/project-1",
      title: "One",
      createdAt: 1,
      updatedAt: 10,
    })
    state.projectsById.set("project-2", {
      id: "project-2",
      localPath: "/tmp/project-2",
      title: "Two",
      createdAt: 2,
      updatedAt: 20,
    })
    state.projectsById.set("project-3", {
      id: "project-3",
      localPath: "/tmp/project-3",
      title: "Three",
      createdAt: 3,
      updatedAt: 15,
    })
    const sidebar = deriveSidebarData(state, {}, { sidebarProjectOrder: ["project-1"] })

    expect(sidebar.projectGroups.map((group) => group.groupKey)).toEqual(["project-1", "project-2", "project-3"])
  })

  test("builds preview and older chat slices using the current sidebar rules", () => {
    const state = createEmptyState()
    state.projectsById.set("project-1", {
      id: "project-1",
      localPath: "/tmp/project",
      title: "Project",
      createdAt: 1,
      updatedAt: 1,
    })
    state.projectIdsByPath.set("/tmp/project", "project-1")
    state.chatsById.set("chat-1", {
      id: "chat-1",
      projectId: "project-1",
      title: "Recent",
      createdAt: 10,
      updatedAt: 10,
      unread: false,
      provider: "claude",
      planMode: false,
      sessionTokensByProvider: {},
      sourceHash: null,
      lastMessageAt: 1_000_000 - 60 * 60 * 1_000,
      lastTurnOutcome: null,
    })
    state.chatsById.set("chat-2", {
      id: "chat-2",
      projectId: "project-1",
      title: "Older",
      createdAt: 20,
      updatedAt: 20,
      unread: false,
      provider: "claude",
      planMode: false,
      sessionTokensByProvider: {},
      sourceHash: null,
      lastMessageAt: 1_000_000 - 26 * 60 * 60 * 1_000,
      lastTurnOutcome: null,
    })

    const sidebar = deriveSidebarData(state, { nowMs: 1_000_000 })

    expect(sidebar.projectGroups[0]?.previewChats.map((chat) => chat.chatId)).toEqual(["chat-1"])
    expect(sidebar.projectGroups[0]?.olderChats.map((chat) => chat.chatId)).toEqual(["chat-2"])
    expect(sidebar.projectGroups[0]?.defaultCollapsed).toBe(false)
  })

  test("lists an old pinned chat above newer chats and keeps it in the preview", () => {
    const state = createEmptyState()
    state.projectsById.set("project-1", { id: "project-1", localPath: "/tmp/project", title: "Project", createdAt: 1, updatedAt: 1 })
    state.projectIdsByPath.set("/tmp/project", "project-1")
    const baseChat = {
      projectId: "project-1",
      unread: false,
      provider: "claude" as const,
      planMode: false,
      sessionTokensByProvider: {},
      sourceHash: null,
      lastTurnOutcome: null,
    }
    state.chatsById.set("chat-pinned", { ...baseChat, id: "chat-pinned", title: "Pinned", createdAt: 10, updatedAt: 10, lastMessageAt: 1_000_000 - 30 * 24 * 60 * 60 * 1_000, pinnedAt: 5_000 })
    state.chatsById.set("chat-new", { ...baseChat, id: "chat-new", title: "New", createdAt: 20, updatedAt: 20, lastMessageAt: 1_000_000 - 60 * 1_000 })
    state.chatsById.set("chat-old", { ...baseChat, id: "chat-old", title: "Old", createdAt: 30, updatedAt: 30, lastMessageAt: 1_000_000 - 26 * 60 * 60 * 1_000 })

    const group = deriveSidebarData(state, { nowMs: 1_000_000 }).projectGroups[0]

    expect(group?.chats.map((chat) => chat.chatId)).toEqual(["chat-pinned", "chat-new", "chat-old"])
    expect(group?.chats[0]?.pinnedAt).toBe(5_000)
    expect(group?.previewChats.map((chat) => chat.chatId)).toEqual(["chat-pinned", "chat-new"])
    expect(group?.olderChats.map((chat) => chat.chatId)).toEqual(["chat-old"])
  })

  test("does not collapse a project whose only chat is an old pinned chat", () => {
    const state = createEmptyState()
    state.projectsById.set("project-1", { id: "project-1", localPath: "/tmp/project", title: "Project", createdAt: 1, updatedAt: 1 })
    state.projectIdsByPath.set("/tmp/project", "project-1")
    const oldChat: ChatRecord = {
      id: "chat-1",
      projectId: "project-1",
      title: "Old",
      createdAt: 10,
      updatedAt: 10,
      unread: false,
      provider: "claude",
      planMode: false,
      sessionTokensByProvider: {},
      sourceHash: null,
      lastMessageAt: 1_000_000 - 30 * 24 * 60 * 60 * 1_000,
      lastTurnOutcome: null,
    }
    state.chatsById.set("chat-1", oldChat)
    expect(deriveSidebarData(state, { nowMs: 1_000_000 }).projectGroups[0]?.defaultCollapsed).toBe(true)

    state.chatsById.set("chat-1", { ...oldChat, pinnedAt: 5_000 })
    expect(deriveSidebarData(state, { nowMs: 1_000_000 }).projectGroups[0]?.defaultCollapsed).toBe(false)
  })

  test("shows all recent chats in the preview before folding older chats", () => {
    const state = createEmptyState()
    state.projectsById.set("project-1", {
      id: "project-1",
      localPath: "/tmp/project",
      title: "Project",
      createdAt: 1,
      updatedAt: 1,
    })
    state.projectIdsByPath.set("/tmp/project", "project-1")

    for (let index = 0; index < 6; index++) {
      const chatNumber = index + 1
      state.chatsById.set(`chat-${chatNumber}`, {
        id: `chat-${chatNumber}`,
        projectId: "project-1",
        title: `Chat ${chatNumber}`,
        createdAt: chatNumber,
        updatedAt: chatNumber,
        unread: false,
        provider: "claude",
        planMode: false,
        sessionTokensByProvider: {},
        sourceHash: null,
        lastMessageAt: 1_000_000 - chatNumber * 60 * 1_000,
        lastTurnOutcome: null,
      })
    }

    const sidebar = deriveSidebarData(state, { nowMs: 1_000_000 })

    expect(sidebar.projectGroups[0]?.previewChats.map((chat) => chat.chatId)).toEqual([
      "chat-1",
      "chat-2",
      "chat-3",
      "chat-4",
      "chat-5",
      "chat-6",
    ])
    expect(sidebar.projectGroups[0]?.olderChats.map((chat) => chat.chatId)).toEqual([])
  })

  test("a project with no chat from the last 24 hours previews only its five most recent chats", () => {
    const state = createEmptyState()
    state.projectsById.set("project-1", { id: "project-1", localPath: "/tmp/project", title: "Project", createdAt: 1, updatedAt: 1 })
    state.projectIdsByPath.set("/tmp/project", "project-1")
    const nowMs = 1_000_000
    for (let age = 1; age <= 7; age++) {
      const chat: ChatRecord = {
        id: `chat-${age}`,
        projectId: "project-1",
        title: `Chat ${age}`,
        createdAt: 1,
        updatedAt: 1,
        unread: false,
        provider: "claude",
        planMode: false,
        sessionTokensByProvider: {},
        sourceHash: null,
        lastMessageAt: nowMs - (24 + age) * 60 * 60 * 1_000,
        lastTurnOutcome: null,
      }
      state.chatsById.set(chat.id, chat)
    }

    const group = deriveSidebarData(state, { nowMs }).projectGroups[0]

    expect(group?.previewChats.map((chat) => chat.chatId)).toEqual(["chat-1", "chat-2", "chat-3", "chat-4", "chat-5"])
    expect(group?.olderChats.map((chat) => chat.chatId)).toEqual(["chat-6", "chat-7"])
  })

  test("disables forking for active and draining chats, but allows pending fork chats", () => {
    const state = createEmptyState()
    state.projectsById.set("project-1", {
      id: "project-1",
      localPath: "/tmp/project",
      title: "Project",
      createdAt: 1,
      updatedAt: 1,
    })
    state.projectIdsByPath.set("/tmp/project", "project-1")
    state.chatsById.set("chat-active", {
      id: "chat-active",
      projectId: "project-1",
      title: "Active",
      createdAt: 1,
      updatedAt: 1,
      unread: false,
      provider: "claude",
      planMode: false,
      sessionTokensByProvider: { claude: "session-active" },
      sourceHash: null,
      lastTurnOutcome: null,
    })
    state.chatsById.set("chat-pending", {
      id: "chat-pending",
      projectId: "project-1",
      title: "Pending fork",
      createdAt: 2,
      updatedAt: 2,
      unread: false,
      provider: "claude",
      planMode: false,
      sessionTokensByProvider: {},
      sourceHash: null,
      pendingForkSessionToken: { provider: "claude", token: "session-parent" },
      lastTurnOutcome: null,
    })
    state.chatsById.set("chat-draining", {
      id: "chat-draining",
      projectId: "project-1",
      title: "Draining",
      createdAt: 3,
      updatedAt: 3,
      unread: false,
      provider: "codex",
      planMode: false,
      sessionTokensByProvider: { codex: "thread-1" },
      sourceHash: null,
      lastTurnOutcome: null,
    })

    const sidebar = deriveSidebarData(state, { activeStatuses: new Map([["chat-active", "running"]]), drainingChatIds: new Set(["chat-draining"]) })

    expect(sidebar.projectGroups[0]?.chats.find((chat) => chat.chatId === "chat-active")?.canFork).toBeUndefined()
    expect(sidebar.projectGroups[0]?.chats.find((chat) => chat.chatId === "chat-pending")?.canFork).toBe(true)
    expect(sidebar.projectGroups[0]?.chats.find((chat) => chat.chatId === "chat-draining")?.canFork).toBeUndefined()
  })

  test("partitions starred projects into starredProjectGroups sorted by starredAt desc, unstarred into projectGroups", () => {
    const state = createEmptyState()
    state.projectsById.set("p1", {
      id: "p1",
      localPath: "/tmp/p1",
      title: "P1",
      createdAt: 1,
      updatedAt: 1,
      starredAt: 1000,
    })
    state.projectsById.set("p2", {
      id: "p2",
      localPath: "/tmp/p2",
      title: "P2",
      createdAt: 2,
      updatedAt: 2,
    })
    state.projectsById.set("p3", {
      id: "p3",
      localPath: "/tmp/p3",
      title: "P3",
      createdAt: 3,
      updatedAt: 3,
      starredAt: 2000,
    })

    const sidebar = deriveSidebarData(state)
    expect(sidebar.starredProjectGroups.map((g) => g.groupKey)).toEqual(["p3", "p1"])
    expect(sidebar.projectGroups.map((g) => g.groupKey)).toEqual(["p2"])
  })

  test("breaks starredProjectGroups ties by groupKey ascending", () => {
    const state = createEmptyState()
    state.projectsById.set("p2", {
      id: "p2",
      localPath: "/tmp/p2",
      title: "P2",
      createdAt: 2,
      updatedAt: 2,
      starredAt: 1000,
    })
    state.projectsById.set("p1", {
      id: "p1",
      localPath: "/tmp/p1",
      title: "P1",
      createdAt: 1,
      updatedAt: 1,
      starredAt: 1000,
    })

    const sidebar = deriveSidebarData(state)
    expect(sidebar.starredProjectGroups.map((g) => g.groupKey)).toEqual(["p1", "p2"])
  })

  test("returns empty starredProjectGroups when no projects are starred", () => {
    const state = createEmptyState()
    state.projectsById.set("p1", {
      id: "p1",
      localPath: "/tmp/p1",
      title: "P1",
      createdAt: 1,
      updatedAt: 1,
    })
    state.projectsById.set("p2", {
      id: "p2",
      localPath: "/tmp/p2",
      title: "P2",
      createdAt: 2,
      updatedAt: 2,
    })

    const sidebar = deriveSidebarData(state)
    expect(sidebar.starredProjectGroups).toEqual([])
    expect(sidebar.projectGroups.map((g) => g.groupKey)).toContain("p1")
    expect(sidebar.projectGroups.map((g) => g.groupKey)).toContain("p2")
  })

  test("deriveSidebarData includes stack summaries", () => {
    const state = createEmptyState()
    state.stacksById.set("s1", {
      id: "s1",
      title: "Integration",
      projectIds: ["p1", "p2"],
      createdAt: 1,
      updatedAt: 1,
    })
    const sidebar = deriveSidebarData(state)
    expect(sidebar.stacks).toHaveLength(1)
    expect(sidebar.stacks[0]?.title).toBe("Integration")
  })

  test("sourceProvider comes from chat history when chats have a provider", () => {
    const state = createEmptyState()
    state.projectsById.set("p1", { id: "p1", localPath: "/tmp/p1", title: "P1", createdAt: 1, updatedAt: 1 })
    state.chatsById.set("c1", {
      id: "c1", projectId: "p1", title: "Chat", createdAt: 1, updatedAt: 1,
      unread: false, provider: "codex" as AgentProvider, planMode: false,
      sessionTokensByProvider: {}, sourceHash: null, lastTurnOutcome: null,
    })
    const sidebar = deriveSidebarData(state)
    expect(sidebar.projectGroups[0]?.sourceProvider).toBe("codex")
  })

  test("sourceProvider comes from discoveredProvidersByPath when only one provider discovered the project", () => {
    const state = createEmptyState()
    state.projectsById.set("p1", { id: "p1", localPath: "/tmp/p1", title: "P1", createdAt: 1, updatedAt: 1 })
    const discoveredProvidersByPath = new Map([
      ["/tmp/p1", ["codex" as AgentProvider]],
    ])
    const sidebar = deriveSidebarData(state, {}, { discoveredProvidersByPath })
    expect(sidebar.projectGroups[0]?.sourceProvider).toBe("codex")
  })

  test("sourceProvider is absent when multiple providers discovered the project", () => {
    const state = createEmptyState()
    state.projectsById.set("p1", { id: "p1", localPath: "/tmp/p1", title: "P1", createdAt: 1, updatedAt: 1 })
    const discoveredProvidersByPath = new Map([
      ["/tmp/p1", ["claude" as AgentProvider, "codex" as AgentProvider]],
    ])
    const sidebar = deriveSidebarData(state, {}, { discoveredProvidersByPath })
    expect(sidebar.projectGroups[0]?.sourceProvider).toBeUndefined()
  })

  test("sourceProvider is absent when project has no chats and no discovery info", () => {
    const state = createEmptyState()
    state.projectsById.set("p1", { id: "p1", localPath: "/tmp/p1", title: "P1", createdAt: 1, updatedAt: 1 })
    const sidebar = deriveSidebarData(state)
    expect(sidebar.projectGroups[0]?.sourceProvider).toBeUndefined()
  })

  test("sourceProvider prefers chat history over discovery info", () => {
    const state = createEmptyState()
    state.projectsById.set("p1", { id: "p1", localPath: "/tmp/p1", title: "P1", createdAt: 1, updatedAt: 1 })
    state.chatsById.set("c1", {
      id: "c1", projectId: "p1", title: "Chat", createdAt: 1, updatedAt: 1,
      unread: false, provider: "claude" as AgentProvider, planMode: false,
      sessionTokensByProvider: {}, sourceHash: null, lastTurnOutcome: null,
    })
    const discoveredProvidersByPath = new Map([
      ["/tmp/p1", ["codex" as AgentProvider]],
    ])
    const sidebar = deriveSidebarData(state, {}, { discoveredProvidersByPath })
    expect(sidebar.projectGroups[0]?.sourceProvider).toBe("claude")
  })

  test("availableProviders includes custom models", () => {
    const state = createEmptyState()
    state.projectsById.set("project-1", {
      id: "project-1",
      localPath: "/tmp/project",
      title: "Project",
      createdAt: 1,
      updatedAt: 1,
    })
    state.projectIdsByPath.set("/tmp/project", "project-1")
    state.chatsById.set("chat-1", {
      id: "chat-1",
      projectId: "project-1",
      title: "Chat",
      createdAt: 1,
      updatedAt: 1,
      unread: false,
      provider: "claude",
      planMode: false,
      sessionTokensByProvider: { claude: "session-1" },
      sourceHash: null,
      lastTurnOutcome: null,
    })

    const custom = [
      { id: "claude-plan-only", label: "Plan Only", provider: "claude" as const, createdAt: 1, updatedAt: 1 },
    ]
    const snap = deriveChatSnapshot(state, "chat-1", { getMessages: () => ({ messages: [], history: { hasOlder: false, olderCursor: null, recentLimit: 200 } }), getTunnelEvents: () => [], catalogSources: { customModels: custom, customProviders: [] } })
    const claude = snap!.availableProviders.find((p) => p.id === "claude")!
    expect(claude.models.some((m) => m.id === "claude-plan-only")).toBe(true)
  })
})

describe("deriveChatSnapshot subagent run summaries", () => {
  function entry(index: number): TranscriptEntry {
    return { _id: `e${index}`, createdAt: index, kind: "assistant_text", text: `step ${index}` }
  }

  function snapshotWithRuns(runs: Array<{ id: string; status: SubagentRunSnapshot["status"]; entryTotal: number }>) {
    const state = createEmptyState()
    state.projectsById.set("p1", {
      id: "p1", localPath: "/tmp/p", title: "P", createdAt: 1, updatedAt: 1,
    })
    state.projectIdsByPath.set("/tmp/p", "p1")
    state.chatsById.set("c1", {
      id: "c1", projectId: "p1", title: "C", createdAt: 1, updatedAt: 1,
      unread: false, provider: "claude", planMode: false,
      sessionTokensByProvider: {}, sourceHash: null, lastTurnOutcome: null,
    })
    state.subagentRunsByChatId.set("c1", new Map(runs.map(({ id, status, entryTotal }): [string, SubagentRunSnapshot] => [id, {
      runId: id, chatId: "c1", subagentId: "s1", subagentName: "alpha", label: null,
      provider: "claude", model: "claude-opus-4-7", status,
      parentUserMessageId: "u1", parentRunId: null, depth: 0,
      startedAt: 1000, finishedAt: status === "running" ? null : 2000, finalText: null, error: null, usage: null,
      entries: Array.from({ length: entryTotal }, (_, index) => entry(index)),
      entriesDropped: 0,
      pendingTool: null,
    }])))
    return deriveChatSnapshot(state, "c1", { getMessages: () => ({ messages: [], history: { hasOlder: false, olderCursor: null, recentLimit: 200 } }), getTunnelEvents: () => [] })
  }

  test("a running run carries its entry count and only the newest entries", () => {
    const total = SUBAGENT_RECENT_ENTRY_LIMIT + 5
    const run = snapshotWithRuns([{ id: "r1", status: "running", entryTotal: total }])!.subagentRuns.r1!
    expect(run.entryCount).toBe(total)
    expect(run.recentEntries.map((e) => e._id)).toEqual(
      Array.from({ length: SUBAGENT_RECENT_ENTRY_LIMIT }, (_, i) => `e${total - SUBAGENT_RECENT_ENTRY_LIMIT + i}`),
    )
    expect("entries" in run).toBe(false)
  })

  test("a settled run carries its entry count but no entries", () => {
    const run = snapshotWithRuns([{ id: "r1", status: "completed", entryTotal: 50 }])!.subagentRuns.r1!
    expect(run.entryCount).toBe(50)
    expect(run.recentEntries).toEqual([])
    expect("entries" in run).toBe(false)
  })
})

describe("deriveChatSnapshot schedules", () => {
  test("empty schedules produces empty map and null live id", () => {
    const state = createEmptyState()
    state.projectsById.set("p1", {
      id: "p1", localPath: "/tmp/p", title: "P", createdAt: 0, updatedAt: 0,
    })
    state.chatsById.set("c1", {
      id: "c1", projectId: "p1", title: "Chat", createdAt: 0, updatedAt: 0,
      unread: false, provider: null, planMode: false, sessionTokensByProvider: {}, sourceHash: null, lastTurnOutcome: null,
    })

    const snapshot = deriveChatSnapshot(state, "c1", { getMessages: () => ({ messages: [], history: { hasOlder: false, olderCursor: null, recentLimit: 0 } }), getTunnelEvents: () => [] })
    expect(snapshot!.schedules).toEqual({})
    expect(snapshot!.liveScheduleId).toBeNull()
  })

  test("proposed event projects to schedules + liveScheduleId", () => {
    const state = createEmptyState()
    state.projectsById.set("p1", {
      id: "p1", localPath: "/tmp/p", title: "P", createdAt: 0, updatedAt: 0,
    })
    state.chatsById.set("c1", {
      id: "c1", projectId: "p1", title: "Chat", createdAt: 0, updatedAt: 0,
      unread: false, provider: null, planMode: false, sessionTokensByProvider: {}, sourceHash: null, lastTurnOutcome: null,
    })
    state.autoContinueEventsByChatId.set("c1", [{
      v: 3, kind: "auto_continue_proposed", timestamp: 1, chatId: "c1", scheduleId: "s1",
      detectedAt: 1, resetAt: 2_000, tz: "Asia/Saigon",
    }])

    const snapshot = deriveChatSnapshot(state, "c1", { getMessages: () => ({ messages: [], history: { hasOlder: false, olderCursor: null, recentLimit: 0 } }), getTunnelEvents: () => [] })
    expect(snapshot!.schedules.s1.state).toBe("proposed")
    expect(snapshot!.liveScheduleId).toBe("s1")
  })
})

describe("deriveTimings", () => {
  const baseTiming = {
    status: "idle" as const,
    stateEnteredAt: 1000,
    activeSessionStartedAt: 500,
    lastTurnStartedAt: null,
    lastTurnDurationMs: null,
    cumulativeMs: { idle: 500, starting: 0, running: 0, failed: 0 },
  }

  test("formats accumulator + nowMs into ChatStateTimings", () => {
    const out = deriveTimings(
      { createdAt: 500 } as any,
      { ...baseTiming },
      undefined,
      undefined,
      3000,
    )
    expect(out.activeSessionStartedAt).toBe(500)
    expect(out.chatCreatedAt).toBe(500)
    expect(out.stateEnteredAt).toBe(1000)
    expect(out.derivedAtMs).toBe(3000)
    expect(out.cumulativeMs.idle).toBe(500 + 2000)
    expect(out.cumulativeMs.waiting_for_user).toBe(0)
  })

  test("waitStartedAt overrides current state to waiting_for_user and adds open segment", () => {
    const out = deriveTimings(
      { createdAt: 500 } as any,
      { ...baseTiming, status: "running", stateEnteredAt: 1500, lastTurnStartedAt: 1500 },
      "waiting_for_user",
      2500,
      3000,
    )
    expect(out.cumulativeMs.waiting_for_user).toBe(500)
    expect(out.stateEnteredAt).toBe(2500)
  })

  test("missing accumulator (legacy chat) falls back to chat.createdAt for everything", () => {
    const out = deriveTimings(
      { createdAt: 1000 } as any,
      undefined,
      undefined,
      undefined,
      4000,
    )
    expect(out.activeSessionStartedAt).toBe(1000)
    expect(out.chatCreatedAt).toBe(1000)
    expect(out.stateEnteredAt).toBe(1000)
    expect(out.cumulativeMs.idle).toBe(3000)
    expect(out.lastTurnDurationMs).toBeNull()
  })
})

describe("stackSummaries", () => {
  test("returns active stacks with member counts in insertion order", () => {
    const state = createEmptyState()
    state.stacksById.set("s1", {
      id: "s1",
      title: "A",
      projectIds: ["p1", "p2"],
      createdAt: 1,
      updatedAt: 1,
    })
    state.stacksById.set("s2", {
      id: "s2",
      title: "B",
      projectIds: ["p2", "p3"],
      createdAt: 2,
      updatedAt: 2,
    })
    const summaries = stackSummaries(state)
    expect(summaries).toHaveLength(2)
    expect(summaries[0]?.title).toBe("A")
    expect(summaries[0]?.memberCount).toBe(2)
    expect(summaries[1]?.title).toBe("B")
    expect(summaries[1]?.memberCount).toBe(2)
  })

  test("excludes deleted stacks", () => {
    const state = createEmptyState()
    state.stacksById.set("s1", {
      id: "s1",
      title: "Gone",
      projectIds: ["p1", "p2"],
      createdAt: 1,
      updatedAt: 2,
      deletedAt: 2,
    })
    expect(stackSummaries(state)).toEqual([])
  })
})

describe("deriveChatSnapshot resolvedBindings", () => {
  function buildSnapshot(state: ReturnType<typeof createEmptyState>, chatId: string) {
    return deriveChatSnapshot(state, chatId, { getMessages: () => ({ messages: [], history: { hasOlder: false, olderCursor: null, recentLimit: 200 } }), getTunnelEvents: () => [] })
  }

  function seedStackChat(opts: { p2Deleted?: boolean } = {}) {
    const state = createEmptyState()
    state.projectsById.set("p1", { id: "p1", localPath: "/p1", title: "Backend", createdAt: 1, updatedAt: 1 })
    state.projectsById.set("p2", {
      id: "p2",
      localPath: "/p2",
      title: "Frontend",
      createdAt: 1,
      updatedAt: 1,
      ...(opts.p2Deleted ? { deletedAt: 2 } : {}),
    })
    state.chatsById.set("c1", {
      id: "c1",
      projectId: "p1",
      title: "Integration",
      createdAt: 1,
      updatedAt: 1,
      unread: false,
      provider: "claude",
      planMode: false,
      sessionTokensByProvider: {},
      sourceHash: null,
      lastTurnOutcome: null,
      stackId: "s1",
      stackBindings: [
        { projectId: "p1", worktreePath: "/p1", role: "primary" },
        { projectId: "p2", worktreePath: "/p2", role: "additional" },
      ],
    })
    return state
  }

  test("includes resolvedBindings when chat has stackBindings", () => {
    const state = seedStackChat()
    const snapshot = buildSnapshot(state, "c1")
    expect(snapshot?.resolvedBindings).toEqual([
      { projectId: "p1", projectTitle: "Backend", worktreePath: "/p1", role: "primary", projectStatus: "active" },
      { projectId: "p2", projectTitle: "Frontend", worktreePath: "/p2", role: "additional", projectStatus: "active" },
    ])
  })

  test("marks deleted peer projects as projectStatus: missing", () => {
    const state = seedStackChat({ p2Deleted: true })
    const snapshot = buildSnapshot(state, "c1")
    expect(snapshot?.resolvedBindings?.[1]).toEqual({
      projectId: "p2",
      projectTitle: "Frontend",
      worktreePath: "/p2",
      role: "additional",
      projectStatus: "missing",
    })
  })

  test("omits resolvedBindings on a solo chat", () => {
    const state = createEmptyState()
    state.projectsById.set("p1", { id: "p1", localPath: "/p1", title: "Solo", createdAt: 1, updatedAt: 1 })
    state.chatsById.set("c1", {
      id: "c1",
      projectId: "p1",
      title: "T",
      createdAt: 1,
      updatedAt: 1,
      unread: false,
      provider: "claude",
      planMode: false,
      sessionTokensByProvider: {},
      sourceHash: null,
      lastTurnOutcome: null,
    })
    const snapshot = buildSnapshot(state, "c1")
    expect(snapshot?.resolvedBindings).toBeUndefined()
  })
})

describe("canForkChat", () => {
  function makeChat(overrides: Partial<ChatRecord>): ChatRecord {
    return {
      id: "c",
      projectId: "p",
      title: "t",
      createdAt: 0,
      updatedAt: 0,
      unread: false,
      provider: "claude" as AgentProvider,
      planMode: false,
      sessionTokensByProvider: {},
      sourceHash: null,
      pendingForkSessionToken: null,
      lastTurnOutcome: null,
      ...overrides,
    }
  }

  test("true when current provider slot has a token", () => {
    const chat = makeChat({ provider: "claude", sessionTokensByProvider: { claude: "x" } })
    expect(canForkChat(chat, new Map(), new Set())).toBe(true)
  })

  test("true when pendingForkSessionToken matches current provider", () => {
    const chat = makeChat({
      provider: "claude",
      sessionTokensByProvider: {},
      pendingForkSessionToken: { provider: "claude", token: "x" },
    })
    expect(canForkChat(chat, new Map(), new Set())).toBe(true)
  })

  test("false when no tokens anywhere", () => {
    const chat = makeChat({ provider: "claude", sessionTokensByProvider: {} })
    expect(canForkChat(chat, new Map(), new Set())).toBe(false)
  })

  test("false when only another provider has a token", () => {
    const chat = makeChat({ provider: "claude", sessionTokensByProvider: { codex: "x" } })
    expect(canForkChat(chat, new Map(), new Set())).toBe(false)
  })

  test("false when pendingFork is for another provider", () => {
    const chat = makeChat({
      provider: "claude",
      sessionTokensByProvider: {},
      pendingForkSessionToken: { provider: "codex", token: "x" },
    })
    expect(canForkChat(chat, new Map(), new Set())).toBe(false)
  })
})

describe("deriveChatSnapshot loopProgress", () => {
  function seedArmedLoopChat() {
    const state = createEmptyState()
    state.projectsById.set("p1", { id: "p1", localPath: "/p1", title: "P", createdAt: 1, updatedAt: 1 })
    state.chatsById.set("c1", {
      id: "c1",
      projectId: "p1",
      title: "Chat",
      createdAt: 1,
      updatedAt: 1,
      unread: false,
      provider: "claude",
      planMode: false,
      sessionTokensByProvider: {},
      sourceHash: null,
      lastTurnOutcome: null,
    })
    state.autoContinueEventsByChatId.set("c1", [
      {
        kind: "loop_armed",
        chatId: "c1",
        timestamp: 100,
        subagentId: "sa-1",
        prompt: "Do the next chunk",
        workdirAbs: "/p1",
      },
    ] as never)
    return state
  }

  const noMessages = () => ({ messages: [], history: { hasOlder: false, olderCursor: null, recentLimit: 200 } })

  test("an armed loop with no tasks yet reports an empty, armed panel", () => {
    const snap = deriveChatSnapshot(seedArmedLoopChat(), "c1", { getMessages: noMessages, getTunnelEvents: () => [] })
    expect(snap?.loopProgress).toEqual({ chatId: "c1", armed: true, rows: [], rateLimit: null, completed: 0, total: 0, legacyUnfinished: 0 })
  })

  test("the chat's native tasks become rows, and retired Kanna tasks only count as unfinished history", () => {
    const state = seedArmedLoopChat()
    state.chatTasksByChatId.set("c1", [
      { v: 3, timestamp: 90, chatId: "c1", type: "chat_task_created", taskId: "k:old", subject: "retired step", source: "kanna" },
      { v: 3, timestamp: 101, chatId: "c1", listId: "kanna-c1", sourceToolUseId: "t101", runId: null, type: "native_task_created", nativeId: "1", subject: "chunk one" },
      { v: 3, timestamp: 102, chatId: "c1", listId: "kanna-c1", sourceToolUseId: "t102", runId: null, type: "native_task_created", nativeId: "2", subject: "chunk two" },
      { v: 3, timestamp: 103, chatId: "c1", listId: "kanna-c1", sourceToolUseId: "t103", runId: null, type: "native_task_updated", nativeId: "1", patch: { status: "completed" } },
    ])
    const snap = deriveChatSnapshot(state, "c1", { getMessages: noMessages, getTunnelEvents: () => [] })
    expect(snap?.loopProgress.rows.map((r) => [r.status, r.label])).toEqual([
      ["done", "chunk one"],
      ["pending", "chunk two"],
    ])
    expect(snap?.loopProgress.completed).toBe(1)
    expect(snap?.loopProgress.total).toBe(2)
    expect(snap?.loopProgress.legacyUnfinished).toBe(1)
  })
})

describe("computeChatActivity", () => {
  function baseState() {
    const state = createEmptyState()
    state.projectsById.set("p1", { id: "p1", localPath: "/p1", title: "P", createdAt: 1, updatedAt: 1 })
    state.chatsById.set("c1", {
      id: "c1", projectId: "p1", title: "C", createdAt: 1, updatedAt: 1,
      unread: false, provider: null, planMode: false,
      sessionTokensByProvider: {}, sourceHash: null, lastTurnOutcome: null,
    })
    return state
  }

  function baseDeps(overrides: Partial<ComputeChatActivityDeps> = {}): ComputeChatActivityDeps {
    return {
      state: baseState(),
      activeStatuses: new Map(),
      nowMs: 1_000_000,
      ...overrides,
    }
  }

  test("all fields are zero/null when no activity", () => {
    const result = computeChatActivity("c1", baseDeps())
    expect(result).toEqual({
      agents: 0,
      workflow: null,
      loop: null,
      backgroundTasks: 0,
      cron: null,
      awaitingAnswer: false,
      lastRunFailure: null,
    })
  })

  function withRuns(...runs: { startedAt: number; status: string; code?: string }[]) {
    const state = baseState()
    const runMap = new Map(runs.map((run, index) => [
      `r${String(index)}`,
      {
        runId: `r${String(index)}`, chatId: "c1", subagentId: "s1", subagentName: "a", label: null,
        provider: "claude", model: "m", status: run.status, parentUserMessageId: "u1", parentRunId: null,
        depth: 0, startedAt: run.startedAt, finishedAt: null, finalText: null,
        error: run.code === undefined ? null : { code: run.code, message: "boom" },
        usage: null, entries: [], pendingTool: null,
      },
    ]))
    state.subagentRunsByChatId.set("c1", runMap as never)
    return state
  }

  test("lastRunFailure reports the newest run's failure and its code", () => {
    const state = withRuns({ startedAt: 5, status: "failed", code: "TIMEOUT" })
    expect(computeChatActivity("c1", baseDeps({ state })).lastRunFailure).toEqual({ code: "TIMEOUT" })
  })

  test("a failure with no error object still reports, with no code", () => {
    const state = withRuns({ startedAt: 5, status: "failed" })
    expect(computeChatActivity("c1", baseDeps({ state })).lastRunFailure).toEqual({ code: null })
  })

  test("a newer run supersedes an older failure", () => {
    const state = withRuns(
      { startedAt: 5, status: "failed", code: "TIMEOUT" },
      { startedAt: 9, status: "running" },
    )
    expect(computeChatActivity("c1", baseDeps({ state })).lastRunFailure).toBeNull()
  })

  test("a cancelled newest run is not a failure", () => {
    const state = withRuns({ startedAt: 5, status: "cancelled", code: "USER_CANCELLED" })
    expect(computeChatActivity("c1", baseDeps({ state })).lastRunFailure).toBeNull()
  })

  test("an older success does not hide the newest failure", () => {
    const state = withRuns(
      { startedAt: 9, status: "failed", code: "MAX_TURNS" },
      { startedAt: 5, status: "completed" },
    )
    expect(computeChatActivity("c1", baseDeps({ state })).lastRunFailure).toEqual({ code: "MAX_TURNS" })
  })

  test("agents counts only running subagent runs", () => {
    const state = baseState()
    const runMap = new Map<string, SubagentRunSnapshot>([
      ["r1", { runId: "r1", chatId: "c1", subagentId: "s1", subagentName: "a", label: null, provider: "claude", model: "m", status: "running", parentUserMessageId: "u1", parentRunId: null, depth: 0, startedAt: 1, finishedAt: null, finalText: null, error: null, usage: null, entries: [], entriesDropped: 0, pendingTool: null }],
      ["r2", { runId: "r2", chatId: "c1", subagentId: "s1", subagentName: "a", label: null, provider: "claude", model: "m", status: "completed", parentUserMessageId: "u1", parentRunId: null, depth: 0, startedAt: 1, finishedAt: 2, finalText: "", error: null, usage: null, entries: [], entriesDropped: 0, pendingTool: null }],
      ["r3", { runId: "r3", chatId: "c1", subagentId: "s1", subagentName: "a", label: null, provider: "claude", model: "m", status: "running", parentUserMessageId: "u1", parentRunId: null, depth: 0, startedAt: 1, finishedAt: null, finalText: null, error: null, usage: null, entries: [], entriesDropped: 0, pendingTool: null }],
    ])
    state.subagentRunsByChatId.set("c1", runMap as never)
    const result = computeChatActivity("c1", baseDeps({ state }))
    expect(result.agents).toBe(2)
  })

  test("workflow picks the first running workflow from registry", () => {
    const workflowRegistry = {
      snapshot: (chatId: string) => chatId === "c1"
        ? [
            { runId: "wf1", status: "completed", workflowName: "done-wf", agentCount: 3 },
            { runId: "wf2", status: "running", workflowName: "active-wf", agentCount: 5 },
          ]
        : [],
    }
    const result = computeChatActivity("c1", baseDeps({ workflowRegistry: workflowRegistry as never }))
    expect(result.workflow).toEqual({ name: "active-wf", agentCount: 5 })
  })

  test("workflow is null when no running workflow", () => {
    const workflowRegistry = {
      snapshot: () => [{ runId: "wf1", status: "completed", workflowName: "done-wf", agentCount: 3 }],
    }
    const result = computeChatActivity("c1", baseDeps({ workflowRegistry: workflowRegistry as never }))
    expect(result.workflow).toBeNull()
  })

  test("loop is null when no loop armed", () => {
    const result = computeChatActivity("c1", baseDeps())
    expect(result.loop).toBeNull()
  })

  test("loop reflects done/total when loop is armed", () => {
    const state = baseState()
    state.autoContinueEventsByChatId.set("c1", [{
      kind: "loop_armed", chatId: "c1", timestamp: 100,
      subagentId: "sa-1", prompt: "Do next chunk",
      workdirAbs: "/p1",
    }] as never)
    state.chatTasksByChatId.set("c1", [
      { v: 3, timestamp: 101, chatId: "c1", listId: "kanna-c1", sourceToolUseId: "t101", runId: null, type: "native_task_created", nativeId: "1", subject: "chunk 1" },
      { v: 3, timestamp: 102, chatId: "c1", listId: "kanna-c1", sourceToolUseId: "t102", runId: null, type: "native_task_created", nativeId: "2", subject: "chunk 2" },
      { v: 3, timestamp: 103, chatId: "c1", listId: "kanna-c1", sourceToolUseId: "t103", runId: null, type: "native_task_created", nativeId: "3", subject: "chunk 3" },
      { v: 3, timestamp: 104, chatId: "c1", listId: "kanna-c1", sourceToolUseId: "t104", runId: null, type: "native_task_updated", nativeId: "1", patch: { status: "completed" } },
      { v: 3, timestamp: 105, chatId: "c1", listId: "kanna-c1", sourceToolUseId: "t105", runId: null, type: "native_task_updated", nativeId: "2", patch: { status: "completed" } },
    ])
    const result = computeChatActivity("c1", baseDeps({ state }))
    expect(result.loop).toEqual({ done: 2, total: 3 })
  })

  test("loop total includes running agents", () => {
    const state = baseState()
    state.autoContinueEventsByChatId.set("c1", [{
      kind: "loop_armed", chatId: "c1", timestamp: 100,
      subagentId: "sa-1", prompt: "Do next chunk",
      workdirAbs: "/p1",
    }] as never)
    const runMap = new Map([
      ["r1", { runId: "r1", chatId: "c1", subagentId: "s1", subagentName: "a", provider: "claude", model: "m", status: "running", parentUserMessageId: "u1", parentRunId: null, depth: 0, startedAt: 1, finishedAt: null, finalText: null, error: null, usage: null, entries: [], entriesDropped: 0, pendingTool: null }],
    ])
    state.subagentRunsByChatId.set("c1", runMap as never)
    state.chatTasksByChatId.set("c1", [
      { v: 3, timestamp: 101, chatId: "c1", listId: "kanna-c1", sourceToolUseId: "t101", runId: null, type: "native_task_created", nativeId: "1", subject: "chunk 1" },
      { v: 3, timestamp: 102, chatId: "c1", listId: "kanna-c1", sourceToolUseId: "t102", runId: null, type: "native_task_created", nativeId: "2", subject: "chunk 2" },
      { v: 3, timestamp: 103, chatId: "c1", listId: "kanna-c1", sourceToolUseId: "t103", runId: null, type: "native_task_updated", nativeId: "1", patch: { status: "completed" } },
    ])
    const result = computeChatActivity("c1", baseDeps({ state }))
    expect(result.loop).toEqual({ done: 1, total: 2 })
  })

  test("backgroundTasks reflects the background task count for the chat", () => {
    const backgroundTasksByChatId = new Map([
      ["c1", [{ id: "t1", taskType: "bash", description: "task" }, { id: "t2", taskType: "agent", description: "agent" }]],
    ])
    const result = computeChatActivity("c1", baseDeps({ backgroundTasksByChatId: backgroundTasksByChatId as never }))
    expect(result.backgroundTasks).toBe(2)
  })

  test("cron picks first unpaused cron job", () => {
    const armed = (scheduleId: string): ChatAutomationEvent => ({
      v: 3, kind: "cron_armed", chatId: "c1", scheduleId, timestamp: 100,
      instruction: "run lint", mode: "spawn", scheduleText: "every 1h", schedule: { type: "interval", ms: 3_600_000 },
    })
    const state = baseState()
    state.autoContinueEventsByChatId.set("c1", [
      armed("job-1"),
      armed("job-2"),
      { v: 3, kind: "cron_paused", chatId: "c1", scheduleId: "job-1", timestamp: 150 },
    ])
    const result = computeChatActivity("c1", baseDeps({ state, nowMs: 200 }))
    expect(result.cron).toEqual({ nextFireAt: 3_600_100, paused: false })
  })

  test("awaitingAnswer is true when status is waiting_for_user", () => {
    const activeStatuses = new Map([["c1", "waiting_for_user" as const]])
    const result = computeChatActivity("c1", baseDeps({ activeStatuses }))
    expect(result.awaitingAnswer).toBe(true)
  })

  test("awaitingAnswer is false for a chat absent from active statuses", () => {
    const result = computeChatActivity("unknown-chat", baseDeps())
    expect(result.awaitingAnswer).toBe(false)
  })

  test("deriveSidebarData includes activity on each chat row", () => {
    const state = createEmptyState()
    state.projectsById.set("p1", { id: "p1", localPath: "/p1", title: "P", createdAt: 1, updatedAt: 1 })
    state.chatsById.set("c1", {
      id: "c1", projectId: "p1", title: "C", createdAt: 1, updatedAt: 1,
      unread: false, provider: null, planMode: false,
      sessionTokensByProvider: {}, sourceHash: null, lastTurnOutcome: null,
    })
    const activeStatuses = new Map([["c1", "waiting_for_user" as const]])
    const sidebar = deriveSidebarData(state, { activeStatuses, nowMs: 1_000_000 })
    const row = sidebar.projectGroups[0]?.chats[0]
    expect(row?.activity.awaitingAnswer).toBe(true)
    expect(row?.activity.agents).toBe(0)
    expect(row?.activity.workflow).toBeNull()
    expect(row?.activity.loop).toBeNull()
    expect(row?.activity.backgroundTasks).toBe(0)
    expect(row?.activity.cron).toBeNull()
  })
})
