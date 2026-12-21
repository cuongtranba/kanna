import { test, expect, type Page } from "@playwright/test"
import { appendFile, mkdir } from "node:fs/promises"
import { join } from "node:path"
import { bootKanna, type KannaBoot } from "../boot"
import { seedWorkspace } from "../workspace-fixture"
import { wsCommand } from "../ws-command"
import { seedVariableSession } from "./seed"

const VARIANT = process.env.R14ZL_VARIANT ?? "unknown"
const OUT = process.env.R14ZL_OUT ?? "/tmp/r14zl/late"
const READ_SESSION = "5e5510aa-0000-4000-8000-00000000c001"
const TURNS = 700
const GROWTH = 37.25
const SCROLL_QUANTUM = 0.5
const EXACT = process.env.R14ZL_EXACT === "1"

let boot: KannaBoot | undefined
let chatId = ""

test.beforeAll(async ({ browser }) => {
  boot = await bootKanna({ seed: async (home) => { await seedWorkspace(home, 0); await seedVariableSession(home, READ_SESSION, TURNS, "Question 1 about the reading rail") }, agent: "fixture" })
  const page = await browser.newPage()
  await page.goto(boot.baseUrl)
  await page.waitForSelector("[data-sidebar]", { state: "attached" })
  chatId = JSON.parse(await wsCommand(page, "import", { type: "sessions.importClaudeSession", sessionIds: [READ_SESSION] })).result?.results?.[0]?.chatId ?? ""
  await page.close()
  if (!chatId) throw new Error("import failed")
  await mkdir(OUT, { recursive: true })
})

test.afterAll(async () => {
  await boot?.stop()
})

async function settle(page: Page) {
  await page.evaluate(async () => {
    const el = document.querySelector("[data-transcript-scroller]")
    if (!(el instanceof HTMLElement)) throw new Error("no transcript scroller")
    const rows = () => [...el.querySelectorAll<HTMLElement>("[data-transcript-row-id]")].map((row) => row.getBoundingClientRect().top).join(",")
    const frame = () => new Promise((resolve) => requestAnimationFrame(resolve))
    let last = `${el.scrollTop}:${el.scrollHeight}:${rows()}`
    let same = 0
    for (let index = 0; index < 600 && same < 10; index += 1) {
      await frame()
      const now = `${el.scrollTop}:${el.scrollHeight}:${rows()}`
      same = now === last ? same + 1 : 0
      last = now
    }
  })
}

async function openAtStraddle(page: Page, viewport: { width: number, height: number }) {
  if (!boot) throw new Error("boot failed")
  await page.setViewportSize(viewport)
  await page.goto(`${boot.baseUrl}/chat/${chatId}`)
  await expect(page.getByText(new RegExp(`^Answer ${TURNS}:`))).toBeVisible()
  await page.evaluate(() => {
    const el = document.querySelector<HTMLElement>("[data-transcript-scroller]")
    if (!el) throw new Error("no transcript scroller")
    el.scrollTop = Math.max(0, el.scrollHeight - el.clientHeight - 1600)
  })
  await settle(page)
  await page.evaluate(() => {
    const el = document.querySelector<HTMLElement>("[data-transcript-scroller]")
    if (!el) throw new Error("no transcript scroller")
    const view = el.getBoundingClientRect()
    const tall = [...el.querySelectorAll<HTMLElement>("[data-transcript-row-id]")].find((row) => {
      const box = row.getBoundingClientRect()
      return box.top >= view.top + 20 && box.height > 120 && box.bottom < view.bottom
    })
    if (!tall) throw new Error("no tall row in view")
    el.scrollTop += tall.getBoundingClientRect().top - view.top + 60
  })
  await settle(page)
}

interface Layout { straddling: string | null, above: string | null, reference: string | null, tops: Record<string, number> }

async function layout(page: Page): Promise<Layout> {
  return await page.evaluate(() => {
    const el = document.querySelector<HTMLElement>("[data-transcript-scroller]")
    if (!el) throw new Error("no transcript scroller")
    const view = el.getBoundingClientRect()
    const rows = [...el.querySelectorAll<HTMLElement>("[data-transcript-row-id]")].sort((a, b) => a.getBoundingClientRect().top - b.getBoundingClientRect().top)
    const tops: Record<string, number> = {}
    for (const row of rows) tops[row.dataset.transcriptRowId ?? ""] = row.getBoundingClientRect().top
    const straddling = rows.find((row) => row.getBoundingClientRect().top < view.top && row.getBoundingClientRect().bottom > view.top)
    const above = rows.filter((row) => row.getBoundingClientRect().bottom <= view.top).at(-1)
    const reference = rows.find((row) => row.getBoundingClientRect().top >= view.top)
    return { straddling: straddling?.dataset.transcriptRowId ?? null, above: above?.dataset.transcriptRowId ?? null, reference: reference?.dataset.transcriptRowId ?? null, tops }
  })
}

async function grow(page: Page, rowId: string): Promise<number> {
  return await page.evaluate(async ({ id, growth }) => {
    const row = document.querySelector<HTMLElement>(`[data-transcript-row-id="${CSS.escape(id)}"]`)
    if (!row) throw new Error("row to grow is not mounted")
    const before = row.getBoundingClientRect().height
    const block = document.createElement("div")
    block.style.height = `${growth}px`
    row.appendChild(block)
    return row.getBoundingClientRect().height - before
  }, { id: rowId, growth: GROWTH })
}

async function topOf(page: Page, rowId: string): Promise<number | null> {
  return await page.evaluate((id) => document.querySelector(`[data-transcript-row-id="${CSS.escape(id)}"]`)?.getBoundingClientRect().top ?? null, rowId)
}

async function record(name: string, data: object) {
  await appendFile(join(OUT, `${VARIANT}.jsonl`), JSON.stringify({ variant: VARIANT, name, ...data }) + "\n")
}

for (const viewport of [{ width: 390, height: 844 }, { width: 768, height: 1024 }, { width: 1440, height: 900 }]) {
  test(`late ${viewport.width}: a row cut by the top edge growing late leaves the first fully visible row where it was`, async ({ page }) => {
    await openAtStraddle(page, viewport)
    const before = await layout(page)
    expect(before.straddling).not.toBeNull()
    expect(before.reference).not.toBeNull()
    const reference = before.reference ?? ""
    const grownBy = await grow(page, before.straddling ?? "")
    await settle(page)
    const after = await topOf(page, reference)
    const drift = after === null ? null : after - before.tops[reference]
    await record(`straddle-${viewport.width}`, { grownBy, referenceBefore: before.tops[reference], referenceAfter: after, drift })
    expect(grownBy).toBeGreaterThan(SCROLL_QUANTUM)
    expect(after).not.toBeNull()
    expect(Math.abs(drift ?? Infinity)).toBeLessThanOrEqual(SCROLL_QUANTUM)
    if (EXACT) expect(drift).toBe(0)
  })

  test(`late ${viewport.width}: a row wholly above the viewport growing late leaves the first fully visible row where it was`, async ({ page }) => {
    await openAtStraddle(page, viewport)
    const before = await layout(page)
    test.skip(before.above === null, "no mounted row wholly above the viewport")
    const reference = before.reference ?? ""
    const grownBy = await grow(page, before.above ?? "")
    await settle(page)
    const after = await topOf(page, reference)
    const drift = after === null ? null : after - before.tops[reference]
    await record(`above-${viewport.width}`, { grownBy, referenceBefore: before.tops[reference], referenceAfter: after, drift })
    expect(Math.abs(drift ?? Infinity)).toBeLessThanOrEqual(SCROLL_QUANTUM)
    if (EXACT) expect(drift).toBe(0)
  })

  test(`late ${viewport.width}: the first fully visible row growing late keeps its own top and pushes only what is below it`, async ({ page }) => {
    await openAtStraddle(page, viewport)
    const before = await layout(page)
    const reference = before.reference ?? ""
    const grownBy = await grow(page, reference)
    await settle(page)
    const after = await topOf(page, reference)
    const drift = after === null ? null : after - before.tops[reference]
    await record(`reference-${viewport.width}`, { grownBy, referenceBefore: before.tops[reference], referenceAfter: after, drift })
    expect(Math.abs(drift ?? Infinity)).toBeLessThanOrEqual(SCROLL_QUANTUM)
    if (EXACT) expect(drift).toBe(0)
  })
}
