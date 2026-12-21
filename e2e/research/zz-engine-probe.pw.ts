import { test, expect } from "@playwright/test"
import { bootKanna, type KannaBoot } from "../boot"
import { seedWorkspace } from "../workspace-fixture"
import { wsCommand } from "../ws-command"
import { seedVariableSession } from "./seed"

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

test("engine probe: version, scrollTop quantisation and transcript opens", async ({ page, browser, browserName }) => {
  if (!boot) throw new Error("boot failed")
  await page.setViewportSize({ width: 768, height: 1024 })
  await page.goto(`${boot.baseUrl}/chat/${chatId}`)
  await expect(page.getByText(/^Answer 700:/)).toBeVisible()
  const quant = await page.evaluate(() => {
    const el = document.querySelector<HTMLElement>("[data-transcript-scroller]")
    if (!el) throw new Error("no scroller")
    const out: Array<[number, number]> = []
    for (const want of [1000.25, 1000.5, 1000.75, 1001.4, 1001.6]) { el.scrollTop = want; out.push([want, el.scrollTop]) }
    return { dpr: window.devicePixelRatio, out }
  })
  console.log(JSON.stringify({ browserName, version: browser.version(), ...quant }))
})
