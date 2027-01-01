import { test, expect } from "@playwright/test"
import { bootKanna, type KannaBoot } from "#e2e/boot.ts"
import { HOLD_MARK } from "#e2e/fixture-agent/index.ts"
import { LONG_SESSION_ID, seedLongSession } from "#e2e/perf/long-session-fixture.ts"
import { wsCommand } from "#e2e/ws-command.ts"

const SCROLLER = "[data-transcript-scroller]"
const SPACE_TAKING_SCROLLBARS = "* { scrollbar-width: auto !important; scrollbar-color: auto !important; }"

let boot: KannaBoot | undefined

test.use({ launchOptions: { ignoreDefaultArgs: ["--hide-scrollbars"] } })

test.beforeAll(async () => {
  boot = await bootKanna({ agent: "fixture", seed: (home) => seedLongSession(home, 60) })
})

test.afterAll(async () => {
  await boot?.stop()
})

test("regression: a visible transcript scrollbar does not shift the session header or the running box off the composer's edges, at the full column width or in a narrow window", async ({ page }) => {
  if (!boot) throw new Error("boot failed")
  await page.setViewportSize({ width: 1440, height: 900 })
  await page.goto(boot.baseUrl)
  await page.waitForSelector("[data-sidebar]", { state: "attached" })
  const imported = JSON.parse(await wsCommand(page, "import", { type: "sessions.importClaudeSession", sessionIds: [LONG_SESSION_ID] }))
  await page.goto(`${boot.baseUrl}/chat/${imported.result?.results?.[0]?.chatId}`)
  await page.addStyleTag({ content: SPACE_TAKING_SCROLLBARS })
  await page.getByRole("textbox", { name: "Session input" }).click()
  await page.keyboard.insertText(`${HOLD_MARK} keep running`)
  await page.keyboard.press("Enter")
  const running = page.locator("[data-turn-outcome=running]")
  await expect(running).toBeVisible()
  const header = page.locator("header").filter({ has: page.getByRole("navigation", { name: "Session views" }) }).filter({ visible: true })

  for (const width of [1440, 900, 600]) {
    await page.setViewportSize({ width, height: 900 })
    await expect.poll(() => page.locator(SCROLLER).evaluate((el) => el instanceof HTMLElement && el.scrollHeight > el.clientHeight && el.offsetWidth > el.clientWidth)).toBe(true)
    await expect.poll(async () => {
      const composer = await page.locator("[class*='@container/composer']").boundingBox()
      const boxes = await Promise.all([header.boundingBox(), running.boundingBox()])
      return Math.max(...boxes.map((box) => box && composer
        ? Math.max(Math.abs(box.x - composer.x), Math.abs(box.x + box.width - composer.x - composer.width))
        : Number.POSITIVE_INFINITY))
    }, { message: `edge offset at ${width}px` }).toBeLessThanOrEqual(0.5)
  }
})
