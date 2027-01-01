import { afterEach, describe, expect, test } from "vite-plus/test"
import { act } from "react"
import { MemoryRouter } from "react-router-dom"
import type { InboxActivityItem, InboxThread } from "#shared/inbox/types.ts"
import { renderClientMarkup } from "#client/lib/testing/renderClientMarkup.tsx"
import { useInboxStore } from "#client/stores/inboxStore.ts"
import { InboxPage } from "#client/app/InboxPage.tsx"

function thread(id: string, overrides: Partial<InboxThread> = {}): InboxThread {
  return {
    id,
    sourceKind: "webhook",
    sourceId: "h1",
    sourceName: "CI",
    threadKey: id,
    sender: `sender-${id}`,
    messages: [{ id: `m-${id}`, deliveryId: "d", ts: 1, payload: { text: "build failed" }, preview: "build failed" }],
    outbound: [],
    drafts: [],
    state: "needs_you",
    unread: true,
    lastMessageAt: 1_000,
    replyCount: 0,
    muted: false,
    ...overrides,
  }
}

function item(id: string, overrides: Partial<InboxActivityItem> = {}): InboxActivityItem {
  return {
    id,
    ts: 900,
    subject: "kanna.turn.failed",
    source: { kind: "store", log: "turns" },
    title: "Turn failed",
    preview: "boom",
    payload: {},
    attention: true,
    unread: true,
    ...overrides,
  }
}

function mount(threadId: string | null) {
  return renderClientMarkup(
    <MemoryRouter>
      <InboxPage threadId={threadId} />
    </MemoryRouter>,
  )
}

function typeInto(input: HTMLInputElement, value: string) {
  return act(async () => {
    const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")?.set
    setter?.call(input, value)
    input.dispatchEvent(new Event("input", { bubbles: true }))
  })
}

function clickButton(container: HTMLElement, label: string) {
  const match = [...container.querySelectorAll("button")].find((button) => button.textContent?.trim().startsWith(label))
  if (!match) throw new Error(`No button labelled ${label}`)
  return act(async () => {
    match.click()
  })
}

afterEach(() => {
  useInboxStore.setState(useInboxStore.getInitialState())
})

function problemItem(id: string, overrides: Partial<InboxActivityItem> = {}): InboxActivityItem {
  return item(id, {
    subject: "kanna.harness.problem",
    title: "Missing file problem reported",
    preview: "reports/q3.csv does not exist",
    chatId: "c1",
    payload: { chatId: "c1", timestamp: 500, origin: "chat", problemKind: "missing_file", summary: "reports/q3.csv does not exist" },
    ...overrides,
  })
}

describe("InboxPage", () => {
  test("a reported problem offers Retry with a note field, and a retried one shows where it went instead", async () => {
    useInboxStore.getState().applySnapshot({
      threads: [],
      items: [problemItem("p1"), problemItem("p2", { unread: false, retried: { at: 800, route: "cron" } })],
      unreadCount: 1,
      total: 2,
    })
    const { container, cleanup } = await mount(null)
    try {
      const retryButtons = [...container.querySelectorAll("button")].filter((button) => button.textContent?.trim() === "Retry")
      expect(retryButtons).toHaveLength(1)
      expect(container.querySelectorAll("input[aria-label='What did you fix? (optional)']")).toHaveLength(1)
      expect(container.textContent).toContain("Ran the cron job again")
    } finally {
      await cleanup()
    }
  })

  test("Activity names every event in words, keeps its source, keeps the technical key for screen readers and search, and labels only failed or attention rows", async () => {
    useInboxStore.getState().applySnapshot({
      threads: [],
      items: [
        item("q1", { ts: 905, subject: "kanna.queue.removed", title: "kanna.queue.removed", preview: "kanna.queue.removed", attention: false, unread: false }),
        item("u1", { ts: 904, subject: "kanna.transcript.user_prompt", source: { kind: "transcript", chatId: "c1" }, title: "kanna.transcript.user_prompt", preview: "Restored the env file", attention: false, unread: false }),
        item("f1", { ts: 903, subject: "kanna.turn.finished", title: "Turn finished", preview: "kanna.turn.finished", attention: false, unread: false }),
        item("x1", { ts: 902 }),
      ],
      unreadCount: 1,
      total: 4,
    })
    const { container, cleanup } = await mount(null)
    try {
      await clickButton(container, "Activity")
      const rows = [...container.querySelectorAll("button")].filter((button) => button.textContent?.includes(" · "))
      const visibleText = (button: Element) => {
        const copy = button.cloneNode(true)
        if (!(copy instanceof HTMLElement)) return ""
        for (const hidden of copy.querySelectorAll(".sr-only")) hidden.remove()
        return copy.textContent ?? ""
      }
      const texts = rows.map(visibleText)
      expect(texts).toHaveLength(4)
      expect(texts[0]).toContain("Queued message removed · Kanna · Queue")
      expect(texts[1]).toContain("Transcript user prompt · Transcript")
      expect(texts[1]).toContain("Restored the env file")
      expect(texts[2]).toContain("Turn finished · Kanna · Turn")
      expect(texts[3]).toContain("Failed")
      for (const text of texts) {
        expect(text).not.toMatch(/kanna\.[a-z]/)
        expect(text).not.toContain("Activity")
      }
      expect(rows[0]?.textContent).toContain("kanna.queue.removed")
      const search = container.querySelector("input[aria-label='Search inbox']")
      if (!(search instanceof HTMLInputElement)) throw new Error("no search box")
      await typeInto(search, "kanna.queue")
      expect([...container.querySelectorAll("button")].filter((button) => button.textContent?.includes(" · ")).map((button) => button.textContent?.split(" · ")[0]?.endsWith("Queued message removed"))).toEqual([true])
    } finally {
      await cleanup()
    }
  })

  test("an empty inbox says nothing needs you and links to the places that feed it", async () => {
    useInboxStore.getState().applySnapshot({ threads: [], items: [], unreadCount: 0, total: 0 })
    const { container, cleanup } = await mount(null)
    try {
      expect(container.textContent).toContain("Nothing needs you. Webhooks and MCP sources land here.")
      expect(container.querySelector("a[href='/webhooks']")).not.toBeNull()
      expect(container.querySelector("a[href='/settings/mcp-sources']")).not.toBeNull()
    } finally {
      await cleanup()
    }
  })

  test("lists threads and attention items and opens the selected thread's agent read", async () => {
    useInboxStore.getState().applySnapshot({
      threads: [
        thread("t1", {
          unread: false,
          chatId: "c1",
          report: { verdict: "needs_you", summary: "Pay the invoice", at: 1, chatId: "c1" },
        }),
      ],
      items: [item("i1"), item("i2", { attention: false, title: "Turn finished" })],
      unreadCount: 2,
      total: 3,
    })
    const { container, cleanup } = await mount("t1")
    try {
      const text = container.textContent ?? ""
      expect(text).toContain("sender-t1")
      expect(text).toContain("Turn failed")
      expect(text).not.toContain("Turn finished")
      expect(text).toContain("Agent's read")
      expect(text).toContain("Pay the invoice")
      expect(container.querySelector("a[href='/chat/c1']")?.textContent).toContain("Open session")
    } finally {
      await cleanup()
    }
  })

  test("before the first snapshot arrives the list shows a skeleton, never the empty state", async () => {
    const { container, cleanup } = await mount(null)
    try {
      expect(container.querySelector("[aria-label='Loading inbox']")).not.toBeNull()
      expect(container.textContent).not.toContain("Nothing needs you")
    } finally {
      await cleanup()
    }
  })

  test("a quick filter and the search box narrow the list and an empty result offers a way back", async () => {
    useInboxStore.getState().applySnapshot({
      threads: [
        thread("a", { sender: "Ada", state: "needs_you" }),
        thread("b", { sender: "Newsletter", state: "fyi", unread: false }),
      ],
      items: [],
      unreadCount: 1,
      total: 2,
    })
    const { container, cleanup } = await mount(null)
    try {
      expect(container.textContent).toContain("Ada")
      expect(container.textContent).toContain("Newsletter")
      await clickButton(container, "FYI")
      expect(container.textContent).not.toContain("Ada")
      expect(container.textContent).toContain("Newsletter")
      await clickButton(container, "All")
      const search = container.querySelector("input[aria-label='Search inbox']")
      if (!(search instanceof HTMLInputElement)) throw new Error("no search box")
      await typeInto(search, "nobody")
      expect(container.textContent).toContain("Clear search")
      await clickButton(container, "Clear search")
      expect(container.textContent).toContain("Ada")
    } finally {
      await cleanup()
    }
  })
})
