import { expect, type Locator, type Page } from "@playwright/test"

export const VIEWPORTS = [{ width: 390, height: 844 }, { width: 768, height: 1024 }, { width: 1440, height: 900 }]
export const SETTLE_FRAME_LIMIT = 30

export interface RowBox { id: string, top: number, bottom: number }
export interface Geometry { scrollTop: number, max: number, offset: number, viewTop: number, viewBottom: number, rows: RowBox[] }

export function transcript(page: Page): Locator {
  return page.locator("[data-transcript-scroller]").first()
}

export async function geometry(scroller: Locator): Promise<Geometry> {
  return await scroller.evaluate((el) => {
    const view = el.getBoundingClientRect()
    const content = el.firstElementChild
    const contentTop = content ? content.getBoundingClientRect().top : view.top
    const rows = [...el.querySelectorAll<HTMLElement>("[data-transcript-row-id]")].map((row) => {
      const box = row.getBoundingClientRect()
      return { id: row.dataset.transcriptRowId ?? "", top: box.top, bottom: box.bottom }
    }).sort((a, b) => a.top - b.top)
    return { scrollTop: el.scrollTop, max: el.scrollHeight - el.clientHeight, offset: contentTop - view.top - el.clientTop + el.scrollTop, viewTop: view.top, viewBottom: view.bottom, rows }
  })
}

export async function chromeAbove(scroller: Locator): Promise<string[]> {
  return await scroller.evaluate((el) => {
    const view = el.getBoundingClientRect()
    const out: string[] = []
    for (let node = el.parentElement, child: Element = el; node; child = node, node = node.parentElement) {
      for (const sibling of node.children) {
        if (sibling === child) continue
        const box = sibling.getBoundingClientRect()
        if (box.height > 0 && box.bottom <= view.top + 1 && box.left < view.right && box.right > view.left) out.push(`${sibling.tagName.toLowerCase()}[${[...sibling.attributes].filter((a) => a.name.startsWith("data-")).map((a) => a.name).join(",")}] top=${box.top} h=${box.height}`)
      }
    }
    return out
  })
}

export async function settle(scroller: Locator): Promise<number> {
  return await scroller.evaluate(async (el) => {
    const frame = () => new Promise((resolve) => requestAnimationFrame(resolve))
    const state = () => {
      const content = el.firstElementChild
      const rows = [...el.querySelectorAll<HTMLElement>("[data-transcript-row-id]")].map((row) => row.getBoundingClientRect().top).join(",")
      return `${el.scrollTop}:${el.scrollHeight}:${content ? content.getBoundingClientRect().top : 0}:${rows}`
    }
    let last = state()
    let lastChange = 0
    let same = 0
    let index = 0
    for (; index < 600 && same < 10; index += 1) {
      await frame()
      const now = state()
      if (now === last) same += 1
      else {
        same = 0
        lastChange = index + 1
      }
      last = now
    }
    return same < 10 ? Number.POSITIVE_INFINITY : lastChange
  })
}

export function firstFullyVisible(g: Geometry, below = 0): RowBox {
  const row = g.rows.find((candidate) => candidate.top >= g.viewTop + below && candidate.bottom <= g.viewBottom)
  if (!row) throw new Error("no fully visible row")
  return row
}

export function topOf(g: Geometry, id: string): number | null {
  return g.rows.find((row) => row.id === id)?.top ?? null
}

export async function grow(scroller: Locator, id: string, px: number): Promise<number> {
  return await scroller.evaluate((el, { rowId, height }) => {
    const selector = `[data-transcript-row-id="${CSS.escape(rowId)}"]`
    const row = el.querySelector<HTMLElement>(selector)
    if (!row) throw new Error("row to grow is not mounted")
    const before = row.getBoundingClientRect().height
    const rule = document.createElement("style")
    rule.dataset.lateGrowth = rowId
    rule.textContent = `${selector}::after { content: ""; display: block; height: ${height}px; }`
    document.head.appendChild(rule)
    return row.getBoundingClientRect().height - before
  }, { rowId: id, height: px })
}

export async function shrink(scroller: Locator, id: string): Promise<number> {
  return await scroller.evaluate((el, rowId) => {
    const row = el.querySelector<HTMLElement>(`[data-transcript-row-id="${CSS.escape(rowId)}"]`)
    const rules = [...document.head.querySelectorAll<HTMLStyleElement>("style[data-late-growth]")].filter((rule) => rule.dataset.lateGrowth === rowId)
    if (!row || rules.length === 0) throw new Error("no late growth to remove")
    const before = row.getBoundingClientRect().height
    for (const rule of rules) rule.remove()
    return before - row.getBoundingClientRect().height
  }, id)
}

export async function scrollToY(scroller: Locator, y: number | "end") {
  await scroller.evaluate((el, target) => {
    el.scrollTop = target === "end" ? el.scrollHeight : target
  }, y)
}

export async function openReadingPosition(page: Page, scroller: Locator, fromEnd: number) {
  await scroller.evaluate((el, distance) => {
    el.scrollTop = Math.max(0, el.scrollHeight - el.clientHeight - distance)
  }, fromEnd)
  expect(await settle(scroller)).toBeLessThanOrEqual(SETTLE_FRAME_LIMIT * 4)
}

export interface HistoryHold { held: string[], release: () => void }

export async function holdHistory(page: Page): Promise<HistoryHold> {
  const held: string[] = []
  const hold: HistoryHold = { held, release: () => {} }
  await page.routeWebSocket(/\/ws$/, (socket) => {
    const server = socket.connectToServer()
    let holding = true
    socket.onMessage((message) => {
      const text = typeof message === "string" ? message : message.toString()
      if (holding && text.includes('"chat.loadHistory"')) {
        held.push(text)
        return
      }
      server.send(message)
    })
    hold.release = () => {
      holding = false
      for (const text of held.splice(0)) server.send(text)
    }
  })
  return hold
}

export async function watchWrites(scroller: Locator) {
  await scroller.evaluate((el) => {
    const counts = { contentStyle: 0, scrolls: 0 }
    Reflect.set(window, "__r14zlWrites", counts)
    const content = el.firstElementChild
    if (content) new MutationObserver((records) => { counts.contentStyle += records.length }).observe(content, { attributes: true, attributeFilter: ["style"] })
    el.addEventListener("scroll", () => { counts.scrolls += 1 }, { passive: true })
  })
}

export async function writes(page: Page): Promise<{ contentStyle: number, scrolls: number }> {
  return await page.evaluate(() => {
    const counts = Reflect.get(window, "__r14zlWrites")
    return { contentStyle: Number(Reflect.get(counts ?? {}, "contentStyle") ?? 0), scrolls: Number(Reflect.get(counts ?? {}, "scrolls") ?? 0) }
  })
}
