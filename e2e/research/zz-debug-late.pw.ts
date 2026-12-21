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

for (const mode of ["child", "row"]) {
  test(`debug late 390 ${mode}`, async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 })
    await page.goto(`${boot!.baseUrl}/chat/${chatId}`)
    await expect(page.getByText(/^Answer 700:/)).toBeVisible()
    await page.evaluate(() => { const el = document.querySelector<HTMLElement>("[data-transcript-scroller]")!; el.scrollTop = Math.max(0, el.scrollHeight - el.clientHeight - 1600) })
    const out = await page.evaluate(async (how) => {
      const el = document.querySelector<HTMLElement>("[data-transcript-scroller]")!
      const frame = () => new Promise((resolve) => requestAnimationFrame(resolve))
      for (let i = 0; i < 60; i += 1) await frame()
      const view = el.getBoundingClientRect().top
      const rows = [...el.querySelectorAll<HTMLElement>("[data-transcript-row-id]")].sort((a, b) => a.getBoundingClientRect().top - b.getBoundingClientRect().top)
      const straddle = rows.find((r) => r.getBoundingClientRect().top < view && r.getBoundingClientRect().bottom > view)
      const reference = rows.find((r) => r.getBoundingClientRect().top >= view)
      const jump = document.querySelector('[aria-label="Scroll to latest message"]') !== null
      const wrap = straddle?.parentElement
      const before = { scrollTop: el.scrollTop, refTop: reference?.getBoundingClientRect().top, straddleH: straddle?.getBoundingClientRect().height, wrapH: wrap?.getBoundingClientRect().height, wrapTag: wrap?.tagName, wrapStyle: wrap?.getAttribute("style"), outerStyle: wrap?.parentElement?.getAttribute("style")?.slice(0, 120), jump }
      const block = document.createElement("div")
      block.style.height = "37.25px"
      if (how === "child") (straddle?.firstElementChild ?? straddle)?.appendChild(block)
      else straddle?.appendChild(block)
      const frames: object[] = []
      for (let i = 0; i < 20; i += 1) { await frame(); frames.push({ i, scrollTop: el.scrollTop, refTop: reference?.getBoundingClientRect().top, straddleH: straddle?.getBoundingClientRect().height, wrapH: wrap?.getBoundingClientRect().height }) }
      return { before, frames: [...frames.slice(0, 4), ...frames.slice(19)] }
    }, mode)
    await writeFile(`/tmp/r14zl/debug-late-${VARIANT}-${mode}.json`, JSON.stringify(out, null, 1))
  })
}
