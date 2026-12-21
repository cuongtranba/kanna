import { test } from "@playwright/test"
import { writeFile } from "node:fs/promises"
import { bootKanna, type KannaBoot } from "../boot"
import { seedWorkspace } from "../workspace-fixture"
import { wsCommand } from "../ws-command"
import { seedVariableSession } from "./seed"

const SESSION = "5e5510aa-0000-4000-8000-00000000e001"
const VARIANT = process.env.R14ZL_VARIANT ?? "unknown"
let boot: KannaBoot | undefined
let chatId = ""

test.beforeAll(async ({ browser }) => {
  boot = await bootKanna({ agent: "fixture", seed: async (home) => { await seedWorkspace(home, 0); await seedVariableSession(home, SESSION, 700, "Question 1 about the probe rail") } })
  const page = await browser.newPage()
  await page.goto(boot.baseUrl)
  await page.waitForSelector("[data-sidebar]", { state: "attached" })
  chatId = JSON.parse(await wsCommand(page, "import", { type: "sessions.importClaudeSession", sessionIds: [SESSION] })).result.results[0].chatId
  await page.close()
})
test.afterAll(async () => { await boot?.stop() })

test("probe", async ({ page }) => {
  const errors: string[] = []
  page.on("pageerror", (error) => errors.push(String(error)))
  page.on("console", (message) => { if (message.type() === "error") errors.push(message.text().slice(0, 300)) })
  await page.setViewportSize({ width: 1440, height: 900 })
  await page.goto(`${boot!.baseUrl}/chat/${chatId}`)
  await page.waitForSelector("[data-transcript-row-id]", { timeout: 20_000 }).catch(() => null)
  await page.evaluate(() => new Promise((resolve) => { let n = 0; const f = () => (++n > 60 ? resolve(null) : requestAnimationFrame(f)); f() }))
  const state = await page.evaluate(() => {
    const el = document.querySelector("[data-transcript-scroller]")
    const rows = [...document.querySelectorAll<HTMLElement>("[data-transcript-row-id]")]
    return { found: !!el, top: el?.scrollTop, height: el?.scrollHeight, client: el?.clientHeight, rows: rows.length, texts: rows.slice(-3).map((r) => (r.textContent ?? "").slice(0, 40)), firstTop: rows[0]?.getBoundingClientRect().top, lastBottom: rows.at(-1)?.getBoundingClientRect().bottom }
  })
  await page.screenshot({ path: `/tmp/r14zl/probe-${VARIANT}.png` })
  await writeFile(`/tmp/r14zl/probe-${VARIANT}.json`, JSON.stringify({ state, errors }, null, 1))
})
