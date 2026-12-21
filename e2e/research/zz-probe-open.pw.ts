import { test, expect } from "@playwright/test"
import { writeFile } from "node:fs/promises"
import { bootKanna, type KannaBoot } from "../boot"
import { seedWorkspace } from "../workspace-fixture"
import { wsCommand } from "../ws-command"
import { seedVariableSession } from "./seed"

const VARIANT = process.env.R14ZL_VARIANT ?? "unknown"
const READ_SESSION = "5e5510aa-0000-4000-8000-00000000c001"
let boot: KannaBoot | undefined
let chatId = ""

test.beforeAll(async ({ browser }) => {
  boot = await bootKanna({ seed: async (home) => { await seedWorkspace(home, 0); await seedVariableSession(home, READ_SESSION, 700, "Question 1 about the reading rail") }, agent: "fixture" })
  const page = await browser.newPage()
  await page.goto(boot.baseUrl)
  await page.waitForSelector("[data-sidebar]", { state: "attached" })
  chatId = JSON.parse(await wsCommand(page, "import", { type: "sessions.importClaudeSession", sessionIds: [READ_SESSION] })).result.results[0].chatId
  await page.close()
})
test.afterAll(async () => { await boot?.stop() })

const sample = (frames: number) => new Promise<object[]>((resolve) => {
  const out: object[] = []
  let n = 0
  const step = () => {
    const el = document.querySelector<HTMLElement>("[data-transcript-scroller]")
    const rows = el ? [...el.querySelectorAll<HTMLElement>("[data-transcript-row-id]")] : []
    const qs = rows.map((row) => Number(/Question (\d+) about/.exec(row.textContent ?? "")?.[1] ?? Infinity))
    const anchorId = Reflect.get(window, "__anchor")
    const anchor = typeof anchorId === "string" ? document.querySelector(`[data-transcript-row-id="${CSS.escape(anchorId)}"]`) : null
    if (n % 5 === 0) out.push({ n, top: el?.scrollTop, height: el?.scrollHeight, rows: rows.length, oldest: Math.min(...qs), anchor: anchorId === undefined ? undefined : anchor ? anchor.getBoundingClientRect().top : null })
    n += 1
    if (n < frames) requestAnimationFrame(step); else resolve(out)
  }
  step()
})

for (const viewport of [{ width: 390, height: 844 }, { width: 1440, height: 900 }]) {
  test(`probe open ${viewport.width}`, async ({ page }) => {
    await page.setViewportSize(viewport)
    await page.goto(`${boot!.baseUrl}/chat/${chatId}`)
    await expect(page.getByText(/^Answer 700:/)).toBeVisible()
    const open = await page.evaluate(sample, 180)
    const settledRows = await page.evaluate(() => {
      const el = document.querySelector<HTMLElement>("[data-transcript-scroller]")!
      const view = el.getBoundingClientRect()
      return { top: el.scrollTop, height: el.scrollHeight, client: el.clientHeight, view: [view.top, view.bottom], rows: [...el.querySelectorAll<HTMLElement>("[data-transcript-row-id]")].map((row) => { const r = row.getBoundingClientRect(); const wrap = row.closest("[data-transcript-row-id]")?.parentElement; return { id: row.dataset.transcriptRowId?.slice(-14), top: r.top, bottom: r.bottom, wrapper: wrap?.parentElement?.getAttribute("style")?.slice(0, 120) } }) }
    })
    const jump = await page.evaluate(() => {
      const el = document.querySelector<HTMLElement>("[data-transcript-scroller]")!
      el.scrollTop = Math.max(0, el.scrollHeight - el.clientHeight - 1600)
      const box = el.getBoundingClientRect()
      const row = [...el.querySelectorAll<HTMLElement>("[data-transcript-row-id]")].find((r) => r.getBoundingClientRect().top >= box.top + 80 && /Answer \d+:/.test(r.textContent ?? ""))
      Reflect.set(window, "__anchor", row?.dataset.transcriptRowId)
      return { set: el.scrollTop, anchor: row?.dataset.transcriptRowId, anchorTop: row?.getBoundingClientRect().top }
    })
    const after = await page.evaluate(sample, 120)
    await writeFile(`/tmp/r14zl/probe-open-${VARIANT}-${viewport.width}.json`, JSON.stringify({ open, settledRows, jump, after }, null, 1))
  })
}
