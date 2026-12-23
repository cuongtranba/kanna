import { afterEach, beforeEach, expect, test } from "vite-plus/test"
import { act } from "react"
import { createRoot, type Root } from "react-dom/client"
import "#client/lib/testing/setupHappyDom.ts"
import type { KannaStatus, SidebarData } from "#shared/types.ts"
import { buildTabId, collectPanes, createDefaultLayout } from "#client/lib/paneTree/index.ts"
import { fixtureChat } from "#client/lib/testing/workspaceFixture.ts"
import { usePaneLayoutStore } from "#client/stores/paneLayoutStore.ts"
import { useWaitingChatTabs } from "#client/app/useWaitingChatTabs.ts"

let root: Root | null = null
let container: HTMLElement | null = null

function Probe({ data, ready }: { data: SidebarData; ready: boolean }) {
  useWaitingChatTabs(data, ready)
  return null
}

function workspace(statusB: KannaStatus, typedInA: number): SidebarData {
  return {
    starredProjectGroups: [],
    projectGroups: [{
      groupKey: "p-alpha",
      localPath: "/work/alpha/kanna-app",
      chats: [
        fixtureChat("chat-a", "Typing here", "idle", "/work/alpha/kanna-app", 1_000 + typedInA),
        fixtureChat("chat-b", "Needs an answer", statusB, "/work/alpha/kanna-app", 900),
      ],
      previewChats: [],
      olderChats: [],
      defaultCollapsed: false,
    }],
    stacks: [],
  }
}

async function render(data: SidebarData, ready = true) {
  await act(async () => { root?.render(<Probe data={data} ready={ready} />) })
}

function tabs() {
  const pane = collectPanes(usePaneLayoutStore.getState().getLayout().root)[0]
  return { ids: pane?.tabs.map((tab) => tab.tabId) ?? [], focused: pane?.focusedTabId ?? null }
}

beforeEach(() => {
  usePaneLayoutStore.setState({ layout: createDefaultLayout(), nodeSequence: 0 })
  usePaneLayoutStore.getState().openTab({ kind: "chat", chatId: "chat-a" })
  container = document.createElement("div")
  document.body.appendChild(container)
  root = createRoot(container)
})

afterEach(() => {
  act(() => root?.unmount())
  container?.remove()
  root = null
  container = null
})

test("a chat that starts waiting while another is being typed in opens one background tab and leaves focus where it was", async () => {
  await render(workspace("running", 0))
  await render(workspace("waiting_for_user", 0))
  await render(workspace("waiting_for_user", 1))
  await render(workspace("waiting_for_user", 2))

  const chatA = buildTabId({ kind: "chat", chatId: "chat-a" })
  const chatB = buildTabId({ kind: "chat", chatId: "chat-b" })
  expect(tabs()).toEqual({ ids: [chatA, chatB], focused: chatA })
})

test("waiting chats seen before the sidebar is ready, or already waiting at first load, open no tabs", async () => {
  await render(workspace("running", 0), false)
  await render(workspace("waiting_for_user", 0), false)
  await render(workspace("waiting_for_user", 0))

  expect(tabs().ids).toEqual([buildTabId({ kind: "chat", chatId: "chat-a" })])
})
