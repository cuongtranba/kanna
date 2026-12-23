import { afterEach, expect, test } from "vite-plus/test"
import { act, createElement } from "react"
import "#client/lib/testing/setupHappyDom.ts"
import { mountView, type MountedView } from "#client/lib/testing/workspaceFixture.ts"
import { buildTabId, collectPanes, createDefaultLayout, findPaneContainingTab } from "#client/lib/paneTree/index.ts"
import { usePaneLayoutStore } from "#client/stores/paneLayoutStore.ts"
import { useTranscriptJumpStore } from "#client/stores/transcriptJumpStore.ts"
import { useJumpTargetRouting } from "#client/app/ChatPage/useJumpTargetRouting.ts"

const views: MountedView[] = []
const A = buildTabId({ kind: "chat", chatId: "a" })
const B = buildTabId({ kind: "chat", chatId: "b" })

afterEach(() => {
  for (const view of views.splice(0)) view.unmount()
  useTranscriptJumpStore.setState({ pending: null, outcomes: {}, claimant: null })
  usePaneLayoutStore.setState({ layout: createDefaultLayout(), nodeSequence: 0, recentTabIds: [] })
})

function Router() {
  useJumpTargetRouting()
  return null
}

async function mountRouter() {
  views.push(await mountView(createElement(Router)))
}

function paneOf(tabId: string): string | null {
  return findPaneContainingTab(usePaneLayoutStore.getState().layout.root, tabId)?.pane.id ?? null
}

async function twoPanes() {
  await act(async () => {
    const layout = usePaneLayoutStore.getState()
    layout.openTab({ kind: "chat", chatId: "a" })
    layout.openTab({ kind: "chat", chatId: "b" })
    layout.splitPane({ tabId: B, targetPaneId: paneOf(B) ?? "", position: "right" })
  })
  const panes = collectPanes(usePaneLayoutStore.getState().layout.root)
  expect(panes.map((pane) => pane.tabs.map((tab) => tab.tabId))).toEqual([[A], [B]])
}

async function askFor(chatId: string, paneId: string | null) {
  await act(async () => useTranscriptJumpStore.getState().requestJump({ chatId, paneId }, "m1", "source"))
}

function jump() {
  const state = useTranscriptJumpStore.getState()
  return { pending: state.pending?.viewer ?? null, outcome: state.outcomes.source ?? null }
}

test("a jump brings its session's tab forward in the pane it was asked for", async () => {
  await act(async () => {
    const layout = usePaneLayoutStore.getState()
    layout.openTab({ kind: "chat", chatId: "a" })
    layout.openTab({ kind: "chat", chatId: "b" })
  })
  await mountRouter()
  const pane = paneOf(A)
  await askFor("a", pane)
  const focused = collectPanes(usePaneLayoutStore.getState().layout.root).find((each) => each.id === pane)
  expect(focused?.focusedTabId).toBe(A)
  expect(jump()).toEqual({ pending: { chatId: "a", paneId: pane }, outcome: "looking" })
})

test("closing the session a jump is waiting for cancels the jump, and reopening the session never replays it", async () => {
  await twoPanes()
  await mountRouter()
  const pane = paneOf(A)
  await askFor("a", pane)
  await act(async () => usePaneLayoutStore.getState().closeTab(A))
  expect(jump()).toEqual({ pending: null, outcome: null })
  await act(async () => usePaneLayoutStore.getState().openTab({ kind: "chat", chatId: "a" }))
  expect(jump()).toEqual({ pending: null, outcome: null })
})

test("moving the session a jump is waiting for into another pane cancels the jump instead of delivering it there", async () => {
  await twoPanes()
  await mountRouter()
  await askFor("a", paneOf(A))
  await act(async () => usePaneLayoutStore.getState().moveTabToPane(A, paneOf(B) ?? ""))
  expect(paneOf(A)).toBe(paneOf(B))
  expect(jump()).toEqual({ pending: null, outcome: null })
})

test("a jump for another pane's session leaves the focused pane and its tab where they were", async () => {
  await twoPanes()
  await mountRouter()
  await act(async () => usePaneLayoutStore.getState().focusPane(paneOf(B) ?? ""))
  await askFor("a", paneOf(A))
  const layout = usePaneLayoutStore.getState().layout
  expect(collectPanes(layout.root).map((pane) => pane.focusedTabId)).toEqual([A, B])
  expect(jump().outcome).toBe("looking")
})
