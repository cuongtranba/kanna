import { afterEach, expect, test } from "vite-plus/test"
import { act, createElement, StrictMode, useMemo, type ReactElement } from "react"
import type { LegendListRef } from "@legendapp/list/react"
import "#client/lib/testing/setupHappyDom.ts"
import { mountView, type MountedView } from "#client/lib/testing/workspaceFixture.ts"
import type { TimerPort } from "#client/ports/timerPort.ts"
import { useTranscriptJumpStore } from "#client/stores/transcriptJumpStore.ts"
import type { ResolvedTranscriptRow } from "#client/app/KannaTranscript.tsx"
import { useTranscriptJump } from "#client/app/ChatPage/useTranscriptJump.ts"

const views: MountedView[] = []
const SETTLE_BEFORE_MS = 1_000

afterEach(() => {
  for (const view of views.splice(0)) view.unmount()
  scrollCalls.length = 0
  useTranscriptJumpStore.setState({ pending: null, outcomes: {}, claimant: null })
})

function manualTimer() {
  let next = 1
  const queue = new Map<number, { callback: () => void; ms: number }>()
  const port: TimerPort = {
    setTimeout: (callback, ms) => { const id = next++; queue.set(id, { callback, ms }); return id },
    clearTimeout: (id) => { queue.delete(id) },
    setInterval: () => next++,
    clearInterval: () => {},
    requestAnimationFrame: () => next++,
    cancelAnimationFrame: () => {},
  }
  const flush = async (rounds = 200) => {
    for (let round = 0; round < rounds; round += 1) {
      const due = [...queue.entries()].filter(([, entry]) => entry.ms < SETTLE_BEFORE_MS)
      if (due.length === 0) return
      for (const [id] of due) queue.delete(id)
      await act(async () => { for (const [, entry] of due) entry.callback() })
    }
  }
  return { port, flush }
}

function rowsFor(ids: readonly string[]): ResolvedTranscriptRow[] {
  return ids.map((id, index) => ({ kind: "single", id: `row-${id}`, message: { id, kind: "assistant_text", timestamp: "2026-01-01T00:00:00.000Z", text: id }, index, isLoading: false, isLatestAskUserQuestion: false, isLatestExitPlanMode: false, completedTurn: null }))
}

interface ViewerProps {
  name: string
  chatId: string
  paneId?: string | null
  rows: readonly ResolvedTranscriptRow[]
  rendered: readonly string[]
  timer: TimerPort
}

const scrollCalls: string[] = []

function Viewer({ name, chatId, paneId = null, rows, rendered, timer }: ViewerProps) {
  const listRef = useMemo(() => {
    const list: Pick<LegendListRef, "getScrollableNode" | "scrollToIndex"> = {
      getScrollableNode: () => document.querySelector(`[data-viewer="${name}"]`),
      scrollToIndex: async () => { scrollCalls.push(name) },
    }
    return { current: list as LegendListRef }
  }, [name])
  const expandToolGroup = useMemo(() => () => {}, [])
  useTranscriptJump(chatId, paneId, rows, listRef, timer, expandToolGroup)
  return createElement("div", { "data-viewer": name },
    createElement("textarea", { "data-draft": name, defaultValue: `draft in ${name}` }),
    rendered.map((id) => createElement("div", { key: id, "data-message-id": id }, id)))
}

async function mount(element: ReactElement): Promise<MountedView> {
  const view = await mountView(element)
  views.push(view)
  return view
}

function viewer(props: ViewerProps, strict = false): ReactElement {
  const element = createElement(Viewer, props)
  return strict ? createElement(StrictMode, null, element) : element
}

function focusedMessage(): string | null {
  return document.activeElement?.getAttribute("data-message-id") ?? null
}

function revealedIn(): string[] {
  return [...document.querySelectorAll("[data-jump-target]")].map((node) => `${node.closest("[data-viewer]")?.getAttribute("data-viewer")}:${node.getAttribute("data-message-id")}`)
}

function outcome(sourceKey: string) {
  return useTranscriptJumpStore.getState().outcomes[sourceKey] ?? null
}

async function requestJump(chatId: string, messageId: string, sourceKey: string, paneId: string | null = null) {
  await act(async () => useTranscriptJumpStore.getState().requestJump({ chatId, paneId }, messageId, sourceKey))
}

function draftOf(name: string) {
  const draft = document.querySelector(`[data-draft="${name}"]`)
  if (!(draft instanceof HTMLTextAreaElement)) throw new Error(`no draft in ${name}`)
  return draft
}

function focusedViewer(): string | null {
  return document.activeElement?.closest("[data-viewer]")?.getAttribute("data-viewer") ?? null
}

const ROWS = rowsFor(["m1", "m2", "m3"])

test("a jump asked for before the transcript has rendered the message is shown once the message mounts", async () => {
  const timer = manualTimer()
  await requestJump("chat-a", "m2", "artifact-2")
  const view = await mount(viewer({ name: "left", chatId: "chat-a", rows: ROWS, rendered: [], timer: timer.port }))
  await timer.flush(5)
  expect(outcome("artifact-2")).toBe("looking")
  await view.render(viewer({ name: "left", chatId: "chat-a", rows: ROWS, rendered: ["m1", "m2", "m3"], timer: timer.port }))
  await timer.flush(5)
  expect(outcome("artifact-2")).toBe("shown")
  expect(focusedMessage()).toBe("m2")
  expect(useTranscriptJumpStore.getState().pending).toBeNull()
})

test("StrictMode's replayed mount keeps the jump and shows it once", async () => {
  const timer = manualTimer()
  await requestJump("chat-a", "m3", "artifact-3")
  await mount(viewer({ name: "left", chatId: "chat-a", rows: ROWS, rendered: ["m1", "m2", "m3"], timer: timer.port }, true))
  await timer.flush(5)
  expect(outcome("artifact-3")).toBe("shown")
  expect(revealedIn()).toEqual(["left:m3"])
})

test("closing the transcript while a jump is looking cancels it, and reopening the session never replays it", async () => {
  const timer = manualTimer()
  const view = await mount(viewer({ name: "left", chatId: "chat-a", rows: ROWS, rendered: [], timer: timer.port }))
  await requestJump("chat-a", "m2", "artifact-2")
  await timer.flush(5)
  expect(outcome("artifact-2")).toBe("looking")
  views.splice(views.indexOf(view), 1)
  view.unmount()
  await timer.flush(5)
  expect(useTranscriptJumpStore.getState().pending).toBeNull()
  expect(outcome("artifact-2")).toBeNull()
  await mount(viewer({ name: "left", chatId: "chat-a", rows: ROWS, rendered: ["m1", "m2", "m3"], timer: timer.port }))
  await timer.flush(5)
  expect(revealedIn()).toEqual([])
  expect(outcome("artifact-2")).toBeNull()
})

test("a second jump replaces the first: the first stops waiting and only the second is shown", async () => {
  const timer = manualTimer()
  const view = await mount(viewer({ name: "left", chatId: "chat-a", rows: ROWS, rendered: [], timer: timer.port }))
  await requestJump("chat-a", "m1", "artifact-1")
  await timer.flush(3)
  await requestJump("chat-a", "m3", "artifact-3")
  expect(outcome("artifact-1")).toBeNull()
  expect(outcome("artifact-3")).toBe("looking")
  await view.render(viewer({ name: "left", chatId: "chat-a", rows: ROWS, rendered: ["m1", "m2", "m3"], timer: timer.port }))
  await timer.flush(5)
  expect(outcome("artifact-1")).toBeNull()
  expect(outcome("artifact-3")).toBe("shown")
  expect(revealedIn()).toEqual(["left:m3"])
})

test("switching the session cancels a jump for the session that was left", async () => {
  const timer = manualTimer()
  const view = await mount(viewer({ name: "left", chatId: "chat-a", rows: ROWS, rendered: [], timer: timer.port }))
  await requestJump("chat-a", "m2", "artifact-2")
  await timer.flush(3)
  await view.render(viewer({ name: "left", chatId: "chat-b", rows: ROWS, rendered: ["m1", "m2", "m3"], timer: timer.port }))
  await timer.flush(5)
  expect(useTranscriptJumpStore.getState().pending).toBeNull()
  expect(outcome("artifact-2")).toBeNull()
  expect(revealedIn()).toEqual([])
})

for (const [target, other] of [["second", "first"], ["first", "second"]] as const) {
  test(`with the session shown in two panes, a jump asked for from the ${target} pane shows the message there and leaves the ${other} pane's scroll, selection and draft alone`, async () => {
    const timer = manualTimer()
    await mount(viewer({ name: "first", chatId: "chat-a", paneId: "pane-first", rows: ROWS, rendered: ["m1", "m2", "m3"], timer: timer.port }))
    await mount(viewer({ name: "second", chatId: "chat-a", paneId: "pane-second", rows: ROWS, rendered: ["m1", "m2", "m3"], timer: timer.port }))
    const untouched = draftOf(other)
    untouched.value = "half-typed reply"
    untouched.setSelectionRange(3, 8)
    draftOf(target).focus()
    await requestJump("chat-a", "m1", "artifact-1", `pane-${target}`)
    await timer.flush(5)
    expect(revealedIn()).toEqual([`${target}:m1`])
    expect(focusedViewer()).toBe(target)
    expect(focusedMessage()).toBe("m1")
    expect(scrollCalls.filter((name) => name === other)).toEqual([])
    expect(untouched.value).toBe("half-typed reply")
    expect([untouched.selectionStart, untouched.selectionEnd]).toEqual([3, 8])
    expect(outcome("artifact-1")).toBe("shown")
  })
}

test("closing the pane a jump is waiting in cancels it instead of moving it to another pane showing the same session", async () => {
  const timer = manualTimer()
  const first = await mount(viewer({ name: "first", chatId: "chat-a", paneId: "pane-first", rows: ROWS, rendered: [], timer: timer.port }))
  await mount(viewer({ name: "second", chatId: "chat-a", paneId: "pane-second", rows: ROWS, rendered: ["m1", "m2", "m3"], timer: timer.port }))
  draftOf("second").focus()
  await requestJump("chat-a", "m2", "artifact-2", "pane-first")
  await timer.flush(3)
  expect(outcome("artifact-2")).toBe("looking")
  views.splice(views.indexOf(first), 1)
  first.unmount()
  await timer.flush(5)
  expect(useTranscriptJumpStore.getState().pending).toBeNull()
  expect(outcome("artifact-2")).toBeNull()
  expect(revealedIn()).toEqual([])
  expect(focusedMessage()).toBeNull()
  expect(scrollCalls).not.toContain("second")
})

test("a jump bound to one pane is shown there under StrictMode while the same session in another pane ignores it", async () => {
  const timer = manualTimer()
  await mount(viewer({ name: "first", chatId: "chat-a", paneId: "pane-first", rows: ROWS, rendered: ["m1", "m2", "m3"], timer: timer.port }, true))
  await mount(viewer({ name: "second", chatId: "chat-a", paneId: "pane-second", rows: ROWS, rendered: ["m1", "m2", "m3"], timer: timer.port }, true))
  await requestJump("chat-a", "m3", "artifact-3", "pane-second")
  await timer.flush(5)
  expect(revealedIn()).toEqual(["second:m3"])
  expect(outcome("artifact-3")).toBe("shown")
})
