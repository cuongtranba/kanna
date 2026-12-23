import { afterEach, describe, expect, test } from "vite-plus/test"
import { flyChatTitleToTab } from "#client/lib/motion/titleFlip.adapter.ts"
import { buildTabId } from "#client/lib/paneTree/tabTarget.ts"


const CHAT_ID = "chat-123"

function buildRow(chatId: string, title: string): HTMLElement {
  const row = document.createElement("div")
  row.setAttribute("data-chat-id", chatId)
  const span = document.createElement("span")
  span.setAttribute("data-flip-title", "")
  span.className = "min-w-0 flex-1 truncate text-sm"
  span.textContent = title
  row.appendChild(span)
  return row
}

function buildTab(chatId: string, title: string): HTMLElement {
  const tab = document.createElement("div")
  tab.setAttribute("data-tab-id", buildTabId({ kind: "chat", chatId }))
  const span = document.createElement("span")
  span.setAttribute("data-flip-title", "")
  span.className = "min-w-0 flex-1 truncate text-xs"
  span.textContent = title
  tab.appendChild(span)
  return tab
}

function withRect(element: HTMLElement, left: number, top: number): HTMLElement {
  const span = element.querySelector("span")
  if (span) {
    span.getBoundingClientRect = () =>
      ({ left, top, width: 120, height: 16, right: left + 120, bottom: top + 16, x: left, y: top, toJSON: () => ({}) })
  }
  return element
}

const immediateRaf = (callback: () => void) => { callback() }

afterEach(() => {
  document.body.innerHTML = ""
})

describe("flyChatTitleToTab", () => {
  test("leaves nothing behind after a completed carry", async () => {
    document.body.appendChild(withRect(buildRow(CHAT_ID, "Fix the parser"), 12, 300))
    document.body.appendChild(withRect(buildTab(CHAT_ID, "Fix the parser"), 320, 40))

    await flyChatTitleToTab(CHAT_ID, { root: document, raf: immediateRaf })

    expect(document.querySelectorAll("[aria-hidden='true']")).toHaveLength(0)
    expect(document.body.children).toHaveLength(2)
  })

  test("finds the tab under its buildTabId rather than the raw chat id", async () => {
    document.body.appendChild(withRect(buildRow(CHAT_ID, "Fix the parser"), 12, 300))
    document.body.appendChild(withRect(buildTab(CHAT_ID, "Fix the parser"), 320, 40))

    const carry = flyChatTitleToTab(CHAT_ID, { root: document, raf: immediateRaf })
    await Promise.resolve()
    await Promise.resolve()

    const clone = document.querySelector("body > [aria-hidden='true']")
    expect(clone?.textContent).toBe("Fix the parser")
    await carry
  })

  test("gives up silently when the tab never appears", async () => {
    document.body.appendChild(withRect(buildRow(CHAT_ID, "Fix the parser"), 12, 300))

    let elapsed = 0
    await flyChatTitleToTab(CHAT_ID, {
      root: document,
      raf: immediateRaf,
      now: () => { elapsed += 100; return elapsed },
    })

    expect(document.body.children).toHaveLength(1)
  })

  test("gives up when neither end exists", async () => {
    let elapsed = 0
    await flyChatTitleToTab(CHAT_ID, {
      root: document,
      raf: immediateRaf,
      now: () => { elapsed += 100; return elapsed },
    })
    expect(document.body.children).toHaveLength(0)
  })

  test("an unpainted end is not flown to", async () => {
    document.body.appendChild(withRect(buildRow(CHAT_ID, "Fix the parser"), 12, 300))
    const tab = buildTab(CHAT_ID, "Fix the parser")
    const span = tab.querySelector("span")
    if (span) {
      span.getBoundingClientRect = () =>
        ({ left: 0, top: 0, width: 0, height: 0, right: 0, bottom: 0, x: 0, y: 0, toJSON: () => ({}) })
    }
    document.body.appendChild(tab)

    let elapsed = 0
    const carry = flyChatTitleToTab(CHAT_ID, {
      root: document,
      raf: immediateRaf,
      now: () => { elapsed += 100; return elapsed },
    })
    await Promise.resolve()
    await Promise.resolve()

    expect(document.querySelector("body > [aria-hidden='true']")).toBeNull()
    await carry
  })

  test("a chat id with selector-special characters cannot break the lookup", async () => {
    const awkward = 'chat"1:2'
    document.body.appendChild(withRect(buildRow(awkward, "Odd"), 12, 300))
    document.body.appendChild(withRect(buildTab(awkward, "Odd"), 320, 40))

    const carry = flyChatTitleToTab(awkward, { root: document, raf: immediateRaf })
    await Promise.resolve()
    await Promise.resolve()

    expect(document.querySelector("body > [aria-hidden='true']")?.textContent).toBe("Odd")
    await carry
  })
})
