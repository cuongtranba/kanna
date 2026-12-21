import { test } from "@playwright/test"
import { bootKanna, type KannaBoot } from "../boot"
import { seedWorkspace } from "../workspace-fixture"
import { wsCommand } from "../ws-command"
import { seedVariableSession } from "./seed"

const SESSION = "5e5510aa-0000-4000-8000-00000000f001"
const VARIANT = process.env.R14ZL_VARIANT ?? "unknown"
const OUT = process.env.R14ZL_OUT ?? "/tmp/r14zl/shots"
let boot: KannaBoot | undefined
let chatId = ""

test.beforeAll(async ({ browser }) => {
  boot = await bootKanna({ agent: "fixture", seed: async (home) => { await seedWorkspace(home, 0); await seedVariableSession(home, SESSION, 700, "Question 1 about the screenshot rail") } })
  const page = await browser.newPage()
  await page.goto(boot.baseUrl)
  await page.waitForSelector("[data-sidebar]", { state: "attached" })
  chatId = JSON.parse(await wsCommand(page, "import", { type: "sessions.importClaudeSession", sessionIds: [SESSION] })).result.results[0].chatId
  await page.close()
})
test.afterAll(async () => { await boot?.stop() })

for (const viewport of [{ width: 390, height: 844 }, { width: 1440, height: 900 }]) {
  test(`transcript tail at ${viewport.width}`, async ({ page }) => {
    await page.setViewportSize(viewport)
    await page.goto(`${boot!.baseUrl}/chat/${chatId}`)
    await page.getByText(/^Answer 700:/).waitFor()
    await page.evaluate(() => new Promise((resolve) => { let n = 0; const f = () => (++n > 30 ? resolve(null) : requestAnimationFrame(f)); f() }))
    await page.locator("[data-transcript-scroller]").screenshot({ path: `${OUT}/${VARIANT}-tail-${viewport.width}.png`, animations: "disabled" })
  })
}
