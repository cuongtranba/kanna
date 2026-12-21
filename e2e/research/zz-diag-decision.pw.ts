import { test, expect } from "@playwright/test"
import { writeFile } from "node:fs/promises"
import { bootKanna, type KannaBoot } from "../boot"
import { PLAN_MARK } from "../fixture-agent"
import { fixtureSessions, seedWorkspace } from "../workspace-fixture"
import { wsCommand } from "../ws-command"

let boot: KannaBoot | undefined
let chatId = ""
const VARIANT = process.env.R14ZL_VARIANT ?? "unknown"
test.use({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true })

test.beforeAll(async ({ browser }) => {
  boot = await bootKanna({ seed: async (home) => { await seedWorkspace(home, 0) }, agent: "fixture" })
  const page = await browser.newPage()
  await page.goto(boot.baseUrl)
  await page.waitForSelector("[data-sidebar]", { state: "attached" })
  const [session] = fixtureSessions(0)
  chatId = JSON.parse(await wsCommand(page, "import", { type: "sessions.importClaudeSession", sessionIds: [session?.id] })).result.results[0].chatId
  await page.goto(`${boot.baseUrl}/chat/${chatId}`)
  await page.getByRole("textbox", { name: "Chat input" }).click()
  await page.keyboard.type(`${PLAN_MARK} Plan the sidebar change`)
  await page.getByRole("button", { name: "Send message" }).click()
  await expect(page.getByRole("button", { name: "Approve & Clear" })).toBeVisible()
  await page.close()
})
test.afterAll(async () => { await boot?.stop() })

const [VW, VH] = (process.env.R14ZL_VP ?? "390x844").split("x").map(Number)
test("diag", async ({ page }) => {
  await page.setViewportSize({ width: VW, height: VH })
  await page.goto(`${boot!.baseUrl}/chat/${chatId}`)
  await expect(page.getByRole("button", { name: "Approve & Clear" })).toBeVisible()
  await page.locator("[data-transcript-scroller]").evaluate((el) => { el.scrollTop = 0 })
  await expect(page.getByRole("button", { name: "Scroll to latest message" })).toBeVisible()
  const info = await page.evaluate(() => {
    const scroller = document.querySelector<HTMLElement>("[data-transcript-scroller]")!
    const sr = scroller.getBoundingClientRect()
    const out: object[] = []
    for (const name of ["Approve", "Approve & Clear", "Suggest Edits"]) {
      const buttons = [...document.querySelectorAll<HTMLElement>("button")].filter((b) => (b.getAttribute("aria-label") ?? b.textContent ?? "").trim() === name)
      const el = buttons.at(-1)
      if (!el) { out.push({ name, missing: true }); continue }
      const r = el.getBoundingClientRect()
      const hit = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2)
      const describe = (n: Element | null) => n ? `${n.tagName.toLowerCase()}.${(n.getAttribute("class") ?? "").slice(0, 60)} row=${n.closest("[data-transcript-row-id]")?.getAttribute("data-transcript-row-id") ?? "-"} inScroller=${scroller.contains(n)}` : "null"
      const ownRow = el.closest("[data-transcript-row-id]")
      out.push({ name, count: buttons.length, rect: [r.top, r.bottom], hit: describe(hit), own: describe(el), ownRowRect: ownRow ? [ownRow.getBoundingClientRect().top, ownRow.getBoundingClientRect().bottom] : null, inFooter: !ownRow })
    }
    const rows = [...scroller.querySelectorAll<HTMLElement>("[data-transcript-row-id]")].map((row) => { const r = row.getBoundingClientRect(); return [row.dataset.transcriptRowId, Math.round(r.top), Math.round(r.bottom)] })
    return { scroller: [sr.top, sr.bottom, scroller.scrollTop, scroller.scrollHeight], out, rows }
  })
  await writeFile(`/tmp/r14zl/diag-decision-${VARIANT}-${VW}-pre.json`, JSON.stringify(info, null, 1))
  const tabs: object[] = []
  for (const name of ["Approve", "Approve & Clear", "Suggest Edits"]) {
    const target = page.getByRole("button", { name, exact: true }).last()
    let steps = 0
    for (; steps < 80; steps += 1) {
      if (await target.evaluate((el) => el === document.activeElement)) break
      await page.keyboard.press("Tab")
    }
    tabs.push(await target.evaluate((el, label) => {
      const scroller = document.querySelector<HTMLElement>("[data-transcript-scroller]")!
      const r = el.getBoundingClientRect()
      const sr = scroller.getBoundingClientRect()
      const hit = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2)
      return { label, focused: el === document.activeElement, rect: [r.top, r.bottom], view: [sr.top, sr.bottom], scrollTop: scroller.scrollTop, scrollHeight: scroller.scrollHeight, hit: hit ? `${hit.tagName.toLowerCase()} ${(hit.getAttribute("class") ?? "").slice(0, 50)} aria=${hit.closest("button")?.getAttribute("aria-label") ?? hit.closest("button")?.textContent?.slice(0, 30) ?? "-"}` : "null", hitInside: hit !== null && el.contains(hit), chain: (() => { const c: string[] = []; let n: Element | null = hit; for (let i = 0; i < 6 && n; i += 1) { const rr = n.getBoundingClientRect(); c.push(`${n.tagName.toLowerCase()} cls=${(n.getAttribute("class") ?? "").slice(0, 40)} style=${(n.getAttribute("style") ?? "").slice(0, 120)} rect=${Math.round(rr.top)}-${Math.round(rr.bottom)} row=${n.getAttribute("data-transcript-row-id") ?? ""}`); n = n.parentElement } return c })(), ownChain: (() => { const c: string[] = []; let n: Element | null = el; for (let i = 0; i < 12 && n; i += 1) { const rr = n.getBoundingClientRect(); c.push(`${n.tagName.toLowerCase()} cls=${(n.getAttribute("class") ?? "").slice(0, 40)} style=${(n.getAttribute("style") ?? "").slice(0, 120)} rect=${Math.round(rr.top)}-${Math.round(rr.bottom)}`); n = n.parentElement } return c })() }
    }, name))
  }
  await writeFile(`/tmp/r14zl/diag-decision-${VARIANT}-${VW}.json`, JSON.stringify({ ...info, tabs }, null, 1))
  await page.screenshot({ path: `/tmp/r14zl/diag-decision-${VARIANT}.png` })
})
