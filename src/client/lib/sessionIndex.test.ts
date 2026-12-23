import { expect, test } from "vite-plus/test"
import type { KannaStatus, SidebarChatRow, SidebarData, SidebarProjectGroup, StackSummary } from "#shared/types.ts"
import {
  buildSessionIndex,
  countSessionsByFilter,
  railSessionLists,
  sessionsInFilter,
  SESSION_FILTERS,
} from "#client/lib/sessionIndex.ts"
import { statusLabel } from "#client/lib/statusLabel.ts"

function row(chatId: string, overrides: Partial<SidebarChatRow> = {}): SidebarChatRow {
  return {
    _id: chatId,
    _creationTime: 0,
    chatId,
    title: chatId,
    status: "idle",
    unread: false,
    localPath: "/work/alpha/kanna-app",
    provider: "claude",
    lastMessageAt: 100,
    activity: {
      agents: 0,
      workflow: null,
      loop: null,
      backgroundTasks: 0,
      cron: null,
      awaitingAnswer: false,
      lastRunFailure: null,
    },
    ...overrides,
  }
}

function group(groupKey: string, localPath: string, chats: SidebarChatRow[], extra: Partial<SidebarProjectGroup> = {}): SidebarProjectGroup {
  return {
    groupKey,
    localPath,
    chats: chats.map((chat) => ({ ...chat, localPath })),
    previewChats: [],
    olderChats: [],
    defaultCollapsed: false,
    ...extra,
  }
}

function stack(id: string, title: string, projectIds: string[]): StackSummary {
  return { id, title, projectIds, memberCount: projectIds.length, createdAt: 0, updatedAt: 0 }
}

function data(groups: SidebarProjectGroup[], stacks: StackSummary[] = [], starred: SidebarProjectGroup[] = []): SidebarData {
  return { starredProjectGroups: starred, projectGroups: groups, stacks }
}

test("a chat that also appears in a project's preview rows is listed once", () => {
  const chat = row("c1")
  const index = buildSessionIndex(data([group("p1", "/work/alpha/kanna-app", [chat], { previewChats: [chat], olderChats: [chat] })]))
  expect(index.sessions.map((entry) => entry.chatId)).toEqual(["c1"])
})

test("a starred project's chats join the same list as unstarred projects", () => {
  const index = buildSessionIndex(data(
    [group("p2", "/work/rallium", [row("c2", { lastMessageAt: 50 })])],
    [],
    [group("p1", "/work/alpha/kanna-app", [row("c1", { lastMessageAt: 90 })], { starredAt: 1 })],
  ))
  expect(index.sessions.map((entry) => entry.chatId)).toEqual(["c1", "c2"])
})

test("a stack chat is owned by its stack, and a same-titled project chat keeps its project owner", () => {
  const index = buildSessionIndex(data(
    [group("p1", "/work/alpha/kanna-app", [
      row("project-chat", { title: "Review sidebar" }),
      row("stack-chat", { title: "Review sidebar", stackId: "s1" }),
    ])],
    [stack("s1", "Platform stack", ["p1", "p2"])],
  ))
  const owners = Object.fromEntries(index.sessions.map((entry) => [entry.chatId, entry.owner]))
  expect(owners["project-chat"]).toMatchObject({ kind: "project", projectId: "p1", label: "kanna-app" })
  expect(owners["stack-chat"]).toMatchObject({ kind: "stack", stackId: "s1", label: "Platform stack" })
})

test("projects that share a folder name get owner labels that tell them apart", () => {
  const index = buildSessionIndex(data([
    group("p1", "/work/alpha/kanna-app", [row("a")]),
    group("p2", "/work/beta/kanna-app", [row("b")]),
    group("p3", "/work/rallium", [row("c")]),
  ]))
  const labels = Object.fromEntries(index.sessions.map((entry) => [entry.chatId, entry.owner.label]))
  expect(labels.a).not.toBe(labels.b)
  expect(labels.a).toContain("kanna-app")
  expect(labels.a).toContain("alpha")
  expect(labels.b).toContain("beta")
  expect(labels.c).toBe("rallium")
})

test("sessions sort by last activity, then creation time, then chat id", () => {
  const index = buildSessionIndex(data([group("p1", "/work/alpha/kanna-app", [
    row("old", { lastMessageAt: 10 }),
    row("never-messaged", { lastMessageAt: undefined, _creationTime: 500 }),
    row("b-tie", { lastMessageAt: 300 }),
    row("a-tie", { lastMessageAt: 300 }),
  ])]))
  expect(index.sessions.map((entry) => entry.chatId)).toEqual(["never-messaged", "a-tie", "b-tie", "old"])
})

test("Recent leaves out pinned sessions, and pinned sessions keep their pin order", () => {
  const index = buildSessionIndex(data([group("p1", "/work/alpha/kanna-app", [
    row("pinned-first", { pinnedAt: 20, lastMessageAt: 1 }),
    row("pinned-second", { pinnedAt: 10, lastMessageAt: 900 }),
    row("recent", { lastMessageAt: 500 }),
  ])]))
  const lists = railSessionLists(index, 10)
  expect(lists.pinned.map((entry) => entry.chatId)).toEqual(["pinned-first", "pinned-second"])
  expect(lists.recent.map((entry) => entry.chatId)).toEqual(["recent"])
})

test("Recent is capped and reports how many sessions it left for All sessions", () => {
  const chats = Array.from({ length: 12 }, (_, index) => row(`c${String(index)}`, { lastMessageAt: 1000 - index }))
  const lists = railSessionLists(buildSessionIndex(data([group("p1", "/work/alpha/kanna-app", chats)])), 5)
  expect(lists.recent.map((entry) => entry.chatId)).toEqual(["c0", "c1", "c2", "c3", "c4"])
  expect(lists.hiddenCount).toBe(7)
})

test("archived sessions stay out of the active list and are reachable on their own", () => {
  const index = buildSessionIndex(data([group("p1", "/work/alpha/kanna-app", [row("live")], {
    archivedChats: [row("gone")],
  })]))
  expect(index.sessions.map((entry) => entry.chatId)).toEqual(["live"])
  expect(index.archived.map((entry) => entry.chatId)).toEqual(["gone"])
})

test("every filter count equals the number of rows that filter shows, and starting counts as running", () => {
  const statuses: KannaStatus[] = ["idle", "starting", "running", "waiting_for_user", "failed", "waiting_for_user"]
  const chats = statuses.map((status, index) => row(`c${String(index)}`, { status }))
  const index = buildSessionIndex(data([group("p1", "/work/alpha/kanna-app", chats, { previewChats: [chats[0]] })]))
  const counts = countSessionsByFilter(index.sessions)
  for (const filter of SESSION_FILTERS) {
    expect(counts[filter]).toBe(sessionsInFilter(index.sessions, filter).length)
  }
  expect(counts).toEqual({ all: 6, needs_you: 2, running: 2, failed: 1, idle: 1 })
})

test("a session waiting on the user reads Needs you and an idle one never reads Completed", () => {
  expect(statusLabel("waiting_for_user")).toBe("Needs you")
  expect(statusLabel("idle")).toBe("Idle")
})

test("240 sessions in one project plus other projects each appear exactly once", () => {
  const bulk = Array.from({ length: 240 }, (_, index) => row(`bulk-${String(index)}`, { lastMessageAt: index }))
  const index = buildSessionIndex(data([
    group("bulk", "/work/bulk", bulk, { previewChats: bulk.slice(0, 5), olderChats: bulk.slice(5) }),
    group("p2", "/work/rallium", [row("other")]),
  ]))
  const ids = index.sessions.map((entry) => entry.chatId)
  expect(ids.length).toBe(241)
  expect(new Set(ids).size).toBe(241)
  expect(index.byId.get("other")?.owner.label).toBe("rallium")
})
