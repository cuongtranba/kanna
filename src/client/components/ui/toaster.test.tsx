import { act } from "react"
import { afterEach, beforeEach, expect, test } from "vite-plus/test"
import type { TimerPort } from "#client/ports/timerPort.ts"
import { renderClientMarkup, type ClientRenderResult } from "#client/lib/testing/renderClientMarkup.tsx"
import { Toaster } from "#client/components/ui/toaster.tsx"
import { noticeToasts, TOAST_LIFETIME_MS, useNoticeToastStore, VISIBLE_TOAST_LIMIT } from "#client/stores/noticeToastStore.ts"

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
  const expire = async () => {
    const due = [...queue.entries()]
    queue.clear()
    await act(async () => { for (const [, entry] of due) entry.callback() })
  }
  return { port, expire, pending: () => [...queue.values()].map((entry) => entry.ms) }
}

let view: ClientRenderResult | null = null

async function mount(timer: TimerPort) {
  view = await renderClientMarkup(<Toaster timer={timer} />)
  return view.container
}

async function show(...requests: Parameters<typeof noticeToasts.show>[0][]) {
  await act(async () => { for (const request of requests) noticeToasts.show(request) })
}

function titles(container: HTMLElement): string[] {
  return [...container.querySelectorAll("[data-notice='toast']")].map((node) => node.textContent ?? "")
}

function button(container: HTMLElement, name: string): HTMLButtonElement {
  const found = [...container.querySelectorAll("button")].find((node) => (node.getAttribute("aria-label") ?? node.textContent) === name)
  if (!found) throw new Error(`no ${name} button`)
  return found
}

beforeEach(() => {
  useNoticeToastStore.setState(useNoticeToastStore.getInitialState())
})

afterEach(async () => {
  await view?.cleanup()
  view = null
})

test("renders nothing until there is something to say", async () => {
  const container = await mount(manualTimer().port)
  expect(container.innerHTML).toBe("")
})

test("a plain toast leaves by itself after its lifetime", async () => {
  const timer = manualTimer()
  const container = await mount(timer.port)
  await show({ tone: "muted", title: "Archived thread" })
  expect(titles(container)).toEqual(["Archived thread"])
  expect(timer.pending()).toEqual([TOAST_LIFETIME_MS])
  await timer.expire()
  expect(titles(container)).toEqual([])
})

test("a failure and a needs-you toast wait for the reader and announce themselves by role", async () => {
  const timer = manualTimer()
  const container = await mount(timer.port)
  await show({ tone: "destructive", title: "Pull failed" }, { tone: "attention", title: "Needs you: Review" })
  expect(timer.pending()).toEqual([])
  expect(container.querySelector("[role='alert']")?.textContent).toContain("Pull failed")
  expect(container.querySelector("[role='status']")?.textContent).toContain("Needs you: Review")
  await act(async () => { button(container, "Dismiss").click() })
  expect(titles(container)).toEqual(["Needs you: Review"])
})

test("pointing at the stack holds every countdown and leaving restarts it", async () => {
  const timer = manualTimer()
  const container = await mount(timer.port)
  await show({ tone: "muted", title: "Archived thread" })
  await act(async () => { useNoticeToastStore.getState().hold() })
  expect(timer.pending()).toEqual([])
  expect(titles(container)).toEqual(["Archived thread"])
  await act(async () => { useNoticeToastStore.getState().release() })
  expect(timer.pending()).toEqual([TOAST_LIFETIME_MS])
})

test("the action runs once and takes its toast with it", async () => {
  const container = await mount(manualTimer().port)
  const ran: string[] = []
  await show({ tone: "muted", title: "Archived thread", action: { label: "Undo", run: () => ran.push("undo") } })
  await act(async () => { button(container, "Undo").click() })
  expect(ran).toEqual(["undo"])
  expect(titles(container)).toEqual([])
})

test("a burst shows the newest three, counts the rest, and clears in one press", async () => {
  const container = await mount(manualTimer().port)
  await show(...["a", "b", "c", "d", "e"].map((title) => ({ tone: "attention" as const, title })))
  expect(titles(container)).toHaveLength(VISIBLE_TOAST_LIMIT)
  expect(titles(container).join("")).toBe("cde")
  expect(container.textContent).toContain("and 2 more")
  await act(async () => { button(container, "Dismiss all").click() })
  expect(container.innerHTML).toBe("")
})
