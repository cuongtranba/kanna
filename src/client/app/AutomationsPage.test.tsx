import { expect, test } from "vite-plus/test"
import { createElement } from "react"
import { buttonNamed, clickOn, mountElement } from "#client/lib/testing/mountView.tsx"
import { EMPTY_CHAT_ACTIVITY, type SidebarData } from "#shared/types.ts"
import { buildSessionIndex } from "#client/lib/sessionIndex.ts"
import { AutomationsView } from "#client/app/AutomationsPage.tsx"

const DATA: SidebarData = {
  starredProjectGroups: [],
  projectGroups: [{
    groupKey: "p1",
    localPath: "/work/kanna",
    chats: [{ _id: "c1", _creationTime: 0, chatId: "c1", title: "Nightly audit", status: "idle", unread: false, localPath: "/work/kanna", provider: "claude", lastMessageAt: 10, activity: EMPTY_CHAT_ACTIVITY }],
    previewChats: [],
    olderChats: [],
    defaultCollapsed: false,
  }],
  stacks: [],
}

test("Automations reaches Cron jobs, Webhooks and a session's workflow runs", async () => {
  const visited: string[] = []
  const { container } = await mountElement(createElement(AutomationsView, { sessions: buildSessionIndex(DATA).sessions, nowMs: 20, onNavigate: (path: string) => visited.push(path) }))
  for (const label of ["Cron jobs", "Webhooks", "Nightly audit"]) await clickOn(buttonNamed(container, label))
  expect(visited).toEqual(["/cron", "/webhooks", "/workflows/c1"])
})
