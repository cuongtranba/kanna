import { test, expect } from "@playwright/test"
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

test("crisp: text under a fractional residual translate", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 })
  await page.goto(`${boot!.baseUrl}/chat/${chatId}`)
  await expect(page.getByText(/^Answer 700:/)).toBeVisible()
  const scroller = page.locator("[data-transcript-scroller]")
  await expect.poll(async () => {
    await scroller.evaluate((el) => { el.scrollTop = 0 })
    return await page.evaluate(() => (document.querySelector("[data-transcript-scroller]")?.firstElementChild as HTMLElement | null)?.style.transform ?? "")
  }, { timeout: 60_000 }).toMatch(/translateY\((?!0px)/)
  await page.evaluate(async () => { for (let i = 0; i < 20; i += 1) await new Promise((r) => requestAnimationFrame(r)) })
  const info = await page.evaluate(() => {
    const el = document.querySelector<HTMLElement>("[data-transcript-scroller]")!
    const content = el.firstElementChild as HTMLElement
    const box = el.getBoundingClientRect()
    return { transform: content.style.transform, clip: { x: box.left, y: box.top + 80, width: Math.min(700, box.width), height: 200 } }
  })
  await page.screenshot({ path: `/tmp/r14zl/crisp/${VARIANT}-with-residual.png`, clip: info.clip })
  await page.evaluate(() => { (document.querySelector("[data-transcript-scroller]")!.firstElementChild as HTMLElement).style.transform = "" })
  await page.screenshot({ path: `/tmp/r14zl/crisp/${VARIANT}-without-residual.png`, clip: info.clip })
  console.log(JSON.stringify(info))
})
