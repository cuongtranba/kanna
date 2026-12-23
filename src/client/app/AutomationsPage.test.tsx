import { afterEach, expect, test } from "vite-plus/test"
import { act, createElement } from "react"
import { createRoot } from "react-dom/client"
import "#client/lib/testing/setupHappyDom.ts"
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

let cleanup: (() => void) | null = null
afterEach(() => {
  cleanup?.()
  cleanup = null
})

test("Automations reaches Cron jobs, Webhooks and a session's workflow runs", async () => {
  const visited: string[] = []
  const container = document.createElement("div")
  document.body.appendChild(container)
  const root = createRoot(container)
  cleanup = () => {
    act(() => root.unmount())
    container.remove()
  }
  await act(async () => {
    root.render(createElement(AutomationsView, { sessions: buildSessionIndex(DATA).sessions, nowMs: 20, onNavigate: (path: string) => visited.push(path) }))
  })
  for (const label of ["Cron jobs", "Webhooks", "Nightly audit"]) {
    const target = [...container.querySelectorAll("button")].find((node) => node.textContent?.includes(label))
    if (!target) throw new Error(`no ${label} entry`)
    await act(async () => {
      target.dispatchEvent(new MouseEvent("click", { bubbles: true }))
    })
  }
  expect(visited).toEqual(["/cron", "/webhooks", "/workflows/c1"])
})
