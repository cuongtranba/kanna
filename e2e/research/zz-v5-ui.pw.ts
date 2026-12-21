import { test, expect, type Page } from "@playwright/test"
import { appendFile, mkdir } from "node:fs/promises"
import { join } from "node:path"
import { bootKanna, type KannaBoot } from "../boot"
import { seedWorkspace } from "../workspace-fixture"
import { wsCommand } from "../ws-command"
import { seedVariableSession } from "./seed"
import { geometry, grow, openReadingPosition, settle, transcript, VIEWPORTS, type Geometry, type RowBox } from "./transcript-probe"

const VARIANT = process.env.R14ZL_VARIANT ?? "unknown"
const OUT = process.env.R14ZL_OUT ?? "/tmp/r14zl/ui"
const READ = "5e5510aa-0000-4000-8000-00000000c001"
const LATE = 37.25

let boot: KannaBoot | undefined
let chatId = ""

test.beforeAll(async ({ browser }) => {
  boot = await bootKanna({ seed: async (home) => { await seedWorkspace(home, 0); await seedVariableSession(home, READ, 700, "Question 1 about the reading rail") }, agent: "fixture" })
  const page = await browser.newPage()
  await page.goto(boot.baseUrl)
  await page.waitForSelector("[data-sidebar]", { state: "attached" })
  chatId = JSON.parse(await wsCommand(page, "import", { type: "sessions.importClaudeSession", sessionIds: [READ] })).result.results[0].chatId
  await page.close()
  await mkdir(OUT, { recursive: true })
})
test.afterAll(async () => { await boot?.stop() })

async function record(name: string, data: object) {
  await appendFile(join(OUT, `${VARIANT}.jsonl`), JSON.stringify({ variant: VARIANT, name, ...data }) + "\n")
}

async function openGrown(page: Page, viewport: { width: number, height: number }) {
  if (!boot) throw new Error("boot failed")
  await page.setViewportSize(viewport)
  await page.goto(`${boot.baseUrl}/chat/${chatId}`)
  const scroller = transcript(page)
  await expect(scroller.locator("[data-transcript-row-id]").first()).toBeVisible()
  await settle(scroller)
  await openReadingPosition(page, scroller, 1600)
  return scroller
}

function cutByTop(g: Geometry): RowBox {
  const row = g.rows.find((candidate) => candidate.top < g.viewTop && candidate.bottom > g.viewTop)
  if (!row) throw new Error("no row cut by the top edge")
  return row
}

for (const viewport of VIEWPORTS) {
  test(`ui ${viewport.width}: while the content holds a sub-pixel offset, nothing inside it is fixed-positioned and hit testing lands on the row drawn there`, async ({ page }) => {
    const scroller = await openGrown(page, viewport)
    await grow(scroller, cutByTop(await geometry(scroller)).id, LATE)
    await settle(scroller)
    const g = await geometry(scroller)
    const probe = await scroller.evaluate((el, rows) => {
      const fixed = [...el.querySelectorAll("*")].filter((node) => getComputedStyle(node).position === "fixed").map((node) => node.tagName)
      const misses = rows.filter((row) => row.bottom - row.top > 4).flatMap((row) => {
        const box = el.getBoundingClientRect()
        const own = el.querySelector(`[data-transcript-row-id="${CSS.escape(row.id)}"]`)?.firstElementChild?.getBoundingClientRect()
        if (!own || own.width === 0) return []
        const x = own.left + own.width / 2
        const y = (Math.max(row.top, box.top) + Math.min(row.bottom, box.bottom)) / 2
        if (y <= box.top || y >= box.bottom) return []
        const target = document.elementFromPoint(x, y)
        if (!target || !el.contains(target)) return []
        const hit = target?.closest("[data-transcript-row-id]")?.getAttribute("data-transcript-row-id")
        return hit === row.id ? [] : [{ row: row.id, hit: hit ?? null, at: target ? `${target.tagName}.${String(target.className).slice(0, 60)}` : null }]
      })
      const transform = el.firstElementChild instanceof HTMLElement ? el.firstElementChild.style.transform : ""
      return { fixed, misses, transform }
    }, g.rows.filter((row) => row.bottom > g.viewTop && row.top < g.viewBottom))
    await record(`ui-fixed-hit-${viewport.width}`, { offset: g.offset, ...probe })
    expect(probe.fixed).toEqual([])
    expect(probe.misses).toEqual([])
  })

  test(`focus ${viewport.width}: a focused row inside the visible transcript keeps focus and its exact place when a row above grows late`, async ({ page }) => {
    const scroller = await openGrown(page, viewport)
    const g = await geometry(scroller)
    const focused = await scroller.evaluate((el, view) => {
      const candidates = [...el.querySelectorAll<HTMLElement>("[data-transcript-row-id]")]
      const target = candidates.find((node) => {
        const box = node.getBoundingClientRect()
        return box.height > 0 && box.top >= view.top && box.bottom <= view.bottom
      })
      if (!target) return null
      target.dataset.r14zlFocus = "true"
      target.tabIndex = -1
      target.focus()
      return { top: target.getBoundingClientRect().top, label: target.getAttribute("aria-label") ?? target.textContent?.slice(0, 20) ?? "" }
    }, { top: g.viewTop, bottom: g.viewBottom })
    if (!focused) throw new Error("no row is fully visible in the transcript")
    await expect(scroller.locator("[data-r14zl-focus]")).toBeFocused()
    await settle(scroller)
    const focusedTop = await scroller.evaluate((el) => el.querySelector<HTMLElement>("[data-r14zl-focus]")?.getBoundingClientRect().top ?? null)
    await grow(scroller, cutByTop(await geometry(scroller)).id, LATE)
    const frames = await settle(scroller)
    const after = await scroller.evaluate((el) => {
      const target = el.querySelector<HTMLElement>("[data-r14zl-focus]")
      return { focused: target !== null && document.activeElement === target, top: target?.getBoundingClientRect().top ?? null }
    })
    await record(`focus-late-${viewport.width}`, { label: focused?.label, atFocus: focused?.top, before: focusedTop, after: after.top, frames, focused: after.focused })
    expect(after.focused).toBe(true)
    expect(after.top).toBe(focusedTop)
  })

  test(`flash ${viewport.width}: opening a long chat never shows an empty band inside the transcript on any frame`, async ({ page }) => {
    if (!boot) throw new Error("boot failed")
    await page.setViewportSize(viewport)
    await page.addInitScript(() => {
      const gaps: number[] = []
      Reflect.set(window, "__r14zlGaps", gaps)
      const frame = () => {
        const scroller = document.querySelector("[data-transcript-scroller]")
        if (scroller) {
          const view = scroller.getBoundingClientRect()
          const rows = [...scroller.querySelectorAll("[data-transcript-row-id]")].map((row) => row.getBoundingClientRect()).filter((box) => box.bottom > view.top && box.top < view.bottom).sort((a, b) => a.top - b.top)
          let widest = 0
          for (let index = 1; index < rows.length; index += 1) widest = Math.max(widest, rows[index].top - rows[index - 1].bottom)
          gaps.push(Math.round(widest * 64) / 64)
        }
        if (gaps.length < 240) requestAnimationFrame(frame)
      }
      requestAnimationFrame(frame)
    })
    await page.goto(`${boot.baseUrl}/chat/${chatId}`)
    const scroller = transcript(page)
    await expect(scroller.locator("[data-transcript-row-id]").first()).toBeVisible()
    await settle(scroller)
    await openReadingPosition(page, scroller, 1600)
    await expect.poll(() => page.evaluate(() => (Reflect.get(window, "__r14zlGaps") ?? []).length)).toBeGreaterThanOrEqual(240)
    const gaps: number[] = await page.evaluate(() => Reflect.get(window, "__r14zlGaps") ?? [])
    const worst = Math.max(0, ...gaps)
    await record(`flash-open-${viewport.width}`, { frames: gaps.length, worst, over1: gaps.filter((gap) => gap > 1).length })
    expect(worst).toBeLessThanOrEqual(1)
  })
}
