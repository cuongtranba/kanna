import { expect, test } from "vite-plus/test"
import type { InboxActivityItem, InboxThread, InboxThreadState } from "#shared/inbox/types.ts"
import { isSilenced } from "#shared/notifications.ts"
import type { SidebarChatRow, UpdateSnapshot } from "#shared/types.ts"
import { arrivingNotices, deriveNotices, needsYou, type NoticeSources } from "#client/app/notices.ts"
import { buildSessionIndex } from "#client/lib/sessionIndex.ts"
import { fixtureChat } from "#client/lib/testing/workspaceFixture.ts"

const PROJECT = "/work/alpha/kanna-app"

function sessionsOf(chats: SidebarChatRow[]) {
  return buildSessionIndex({
    starredProjectGroups: [],
    projectGroups: [{ groupKey: "p-alpha", localPath: PROJECT, chats, previewChats: [], olderChats: [], defaultCollapsed: false }],
  }).sessions
}

function thread(id: string, state: InboxThreadState, overrides: Partial<InboxThread> = {}): InboxThread {
  return {
    id,
    sourceKind: "webhook",
    sourceId: "h",
    sourceName: "CI",
    threadKey: id,
    sender: `sender-${id}`,
    messages: [],
    outbound: [],
    drafts: [],
    state,
    unread: true,
    lastMessageAt: 500,
    replyCount: 0,
    muted: false,
    ...overrides,
  }
}

function activity(id: string, overrides: Partial<InboxActivityItem> = {}): InboxActivityItem {
  return { id, ts: 400, subject: "cron.run.failed", source: { kind: "store", log: "cron" }, title: "Nightly sync failed", preview: "", payload: {}, attention: true, unread: true, ...overrides }
}

const UPDATE: UpdateSnapshot = {
  currentVersion: "1.0.0",
  latestVersion: "1.1.0",
  status: "available",
  updateAvailable: true,
  lastCheckedAt: 50,
  error: null,
  installAction: "restart",
  reloadRequestedAt: null,
}

function sources(overrides: Partial<NoticeSources> = {}): NoticeSources {
  return { sessions: [], threads: [], items: [], update: null, ...overrides }
}

test("a waiting session, a failed session and an unread finished one each become one notice, and a read idle or running one none", () => {
  const notices = deriveNotices(sources({
    sessions: sessionsOf([
      fixtureChat("w", "Review sidebar", "waiting_for_user", PROJECT, 900),
      fixtureChat("f", "Release worker", "failed", PROJECT, 800),
      { ...fixtureChat("d", "Docs pass", "idle", PROJECT, 700), unread: true },
      fixtureChat("i", "Old idle work", "idle", PROJECT, 600),
      fixtureChat("r", "Still running", "running", PROJECT, 950),
    ]),
  }))
  expect(notices.map((notice) => [notice.id, notice.tone, notice.label])).toEqual([
    ["chat:w:needs-you", "attention", "Needs you"],
    ["chat:f:failed", "destructive", "Failed"],
    ["chat:d:finished", "muted", "Finished"],
  ])
  expect(notices[0]?.path).toBe("/chat/w")
})

test("what needs you leads the list, newest first, whatever arrived later", () => {
  const notices = deriveNotices(sources({
    sessions: sessionsOf([
      fixtureChat("old", "Old question", "waiting_for_user", PROJECT, 100),
      fixtureChat("f", "Just failed", "failed", PROJECT, 999),
      fixtureChat("new", "New question", "waiting_for_user", PROJECT, 300),
    ]),
  }))
  expect(notices.map((notice) => notice.chatId)).toEqual(["new", "old", "f"])
})

test("regression: a session is not finished while its background work still runs", () => {
  const resting = { ...fixtureChat("d", "Docs pass", "idle", PROJECT, 700), unread: true }
  const working = { ...resting, activity: { ...resting.activity, backgroundTasks: 1 } }
  expect(deriveNotices(sources({ sessions: sessionsOf([working]) }))).toEqual([])
  expect(deriveNotices(sources({ sessions: sessionsOf([resting]) }))).toMatchObject([{ id: "chat:d:finished" }])
})

test("a background failure is silenced with the project of its session", () => {
  const [notice] = deriveNotices(sources({
    sessions: sessionsOf([fixtureChat("i", "Nightly", "idle", PROJECT, 600)]),
    items: [activity("cron", { chatId: "i" })],
  }))
  if (notice === undefined) throw new Error("expected a notice")
  expect(isSilenced(notice, { mutedChatIds: [], mutedProjectPaths: [PROJECT] })).toBe(true)
})

test("an inbox thread is a notice only while it needs you and is not muted", () => {
  const notices = deriveNotices(sources({
    threads: [thread("a", "needs_you"), thread("b", "fyi"), thread("c", "needs_you", { muted: true })],
  }))
  expect(notices.map((notice) => notice.id)).toEqual(["thread:a"])
  expect(notices[0]?.path).toBe("/inbox/a")
  expect(needsYou(notices[0] ?? { tone: "muted" })).toBe(true)
})

test("an activity item is dropped when its session already speaks for it, or once it is read", () => {
  const notices = deriveNotices(sources({
    sessions: sessionsOf([fixtureChat("w", "Review sidebar", "waiting_for_user", PROJECT, 900)]),
    items: [
      activity("covered", { chatId: "w" }),
      activity("read", { unread: false }),
      activity("quiet", { attention: false }),
      activity("kept"),
    ],
  }))
  expect(notices.map((notice) => notice.id)).toEqual(["chat:w:needs-you", "activity:kept"])
  expect(notices[1]?.tone).toBe("destructive")
})

test("an available update is one calm notice that links to the changelog", () => {
  const [notice] = deriveNotices(sources({ update: UPDATE }))
  expect(notice).toMatchObject({ id: "update:1.1.0", tone: "active", title: "Kanna 1.1.0 is available", path: "/settings/changelog" })
  expect(deriveNotices(sources({ update: { ...UPDATE, updateAvailable: false } }))).toEqual([])
})

test("only a notice that was not there before arrives, and an update never does", () => {
  const before = deriveNotices(sources({ sessions: sessionsOf([fixtureChat("w", "Review", "waiting_for_user", PROJECT, 900)]) }))
  const after = deriveNotices(sources({
    sessions: sessionsOf([fixtureChat("w", "Review", "waiting_for_user", PROJECT, 900), fixtureChat("f", "Worker", "failed", PROJECT, 950)]),
    update: UPDATE,
  }))
  expect(arrivingNotices(new Set(before.map((notice) => notice.id)), after).map((notice) => notice.id)).toEqual(["chat:f:failed"])
})

test("a session that moves from waiting to failed arrives again as a different notice", () => {
  const before = deriveNotices(sources({ sessions: sessionsOf([fixtureChat("w", "Review", "waiting_for_user", PROJECT, 900)]) }))
  const after = deriveNotices(sources({ sessions: sessionsOf([fixtureChat("w", "Review", "failed", PROJECT, 950)]) }))
  expect(arrivingNotices(new Set(before.map((notice) => notice.id)), after).map((notice) => notice.id)).toEqual(["chat:w:failed"])
})

test("a silenced session and a muted project both mute their notices", () => {
  const [notice] = deriveNotices(sources({ sessions: sessionsOf([fixtureChat("w", "Review", "waiting_for_user", PROJECT, 900)]) }))
  if (notice === undefined) throw new Error("expected a notice")
  expect(isSilenced(notice, null)).toBe(false)
  expect(isSilenced(notice, { mutedChatIds: [], mutedProjectPaths: [] })).toBe(false)
  expect(isSilenced(notice, { mutedChatIds: ["w"], mutedProjectPaths: [] })).toBe(true)
  expect(isSilenced(notice, { mutedChatIds: [], mutedProjectPaths: [PROJECT] })).toBe(true)
})
