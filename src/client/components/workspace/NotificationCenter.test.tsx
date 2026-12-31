import { afterEach, beforeEach, expect, test } from "vite-plus/test"
import { NotificationBell } from "#client/components/workspace/NotificationCenter.tsx"
import { buttonNamed, clickOn, mountView, type MountedView } from "#client/lib/testing/mountView.tsx"
import { fixtureChat, WORKSPACE_DATA } from "#client/lib/testing/workspaceFixture.ts"
import { useInboxStore } from "#client/stores/inboxStore.ts"
import { useKannaStateStore } from "#client/stores/kannaStateStore.ts"
import { useNotificationCenterStore } from "#client/stores/notificationCenterStore.ts"

const views: MountedView[] = []
const opened: string[] = []

async function mountBell() {
  const view = await mountView(<NotificationBell onOpen={(path) => opened.push(path)} />)
  views.push(view)
  return view
}

function bell(): HTMLButtonElement {
  return buttonNamed(document.body, "Notifications")
}

function rowIds(): string[] {
  return [...document.body.querySelectorAll("[data-notice-id]")].map((node) => node.getAttribute("data-notice-id") ?? "")
}

function resetStores() {
  useKannaStateStore.setState(useKannaStateStore.getInitialState())
  useInboxStore.setState(useInboxStore.getInitialState())
  useNotificationCenterStore.setState(useNotificationCenterStore.getInitialState())
}

beforeEach(resetStores)

afterEach(() => {
  for (const view of views.splice(0)) view.unmount()
  opened.length = 0
  resetStores()
})

test("with nothing waiting the bell is only a bell", async () => {
  await mountBell()
  expect(bell().textContent).toBe("")
  expect(bell().getAttribute("aria-describedby")).toBeNull()
})

test("the count sits beside the bell and is read out as its description", async () => {
  useKannaStateStore.setState({ sidebarData: WORKSPACE_DATA })
  await mountBell()
  const describedBy = bell().getAttribute("aria-describedby") ?? ""
  expect(document.getElementById(describedBy)?.textContent).toBe("2 need you")
  expect(bell().getAttribute("aria-label")).toBe("Notifications")
})

test("opening lists what needs you first and everything else under Earlier", async () => {
  useKannaStateStore.setState({
    sidebarData: {
      starredProjectGroups: [],
      projectGroups: [{
        groupKey: "p-alpha",
        localPath: "/work/alpha/kanna-app",
        chats: [
          fixtureChat("f1", "Release worker", "failed", "/work/alpha/kanna-app", 950),
          fixtureChat("w1", "Review sidebar layout", "waiting_for_user", "/work/alpha/kanna-app", 900),
        ],
        previewChats: [],
        olderChats: [],
        defaultCollapsed: false,
      }],
    },
  })
  await mountBell()
  await clickOn(bell())
  expect(rowIds()).toEqual(["chat:w1:needs-you", "chat:f1:failed"])
  expect([...document.body.querySelectorAll("h3")].map((node) => node.textContent)).toEqual(["Needs you", "Earlier"])
})

test("the Needs you filter hides the rest and survives closing the popover", async () => {
  useKannaStateStore.setState({
    sidebarData: {
      starredProjectGroups: [],
      projectGroups: [{
        groupKey: "p-alpha",
        localPath: "/work/alpha/kanna-app",
        chats: [
          fixtureChat("f1", "Release worker", "failed", "/work/alpha/kanna-app", 950),
          fixtureChat("w1", "Review sidebar layout", "waiting_for_user", "/work/alpha/kanna-app", 900),
        ],
        previewChats: [],
        olderChats: [],
        defaultCollapsed: false,
      }],
    },
  })
  await mountBell()
  await clickOn(bell())
  await clickOn(buttonNamed(document.body, "Needs you 1"))
  expect(rowIds()).toEqual(["chat:w1:needs-you"])
  expect(useNotificationCenterStore.getState().filter).toBe("needs_you")
})

test("choosing a row opens its session and closes the popover", async () => {
  useKannaStateStore.setState({ sidebarData: WORKSPACE_DATA })
  await mountBell()
  await clickOn(bell())
  const row = document.body.querySelector("[data-notice-id='chat:w1:needs-you']")
  if (!row) throw new Error("no row")
  await clickOn(row)
  expect(opened).toEqual(["/chat/w1"])
  expect(rowIds()).toEqual([])
})

test("an empty center says so and still links to the inbox and the settings", async () => {
  await mountBell()
  await clickOn(bell())
  expect(document.body.textContent).toContain("You’re all caught up.")
  await clickOn(buttonNamed(document.body, "Notification settings"))
  expect(opened).toEqual(["/settings/notifications"])
})
