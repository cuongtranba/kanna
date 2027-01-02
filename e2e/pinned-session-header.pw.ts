import { test, expect, type Locator, type Page } from "@playwright/test"
import { bootKanna, type KannaBoot } from "#e2e/boot.ts"
import { LONG_SESSION_ID, seedLongSession } from "#e2e/perf/long-session-fixture.ts"
import { wsCommand } from "#e2e/ws-command.ts"

const SCROLLER = "[data-transcript-scroller]"

let boot: KannaBoot | undefined
let chatId = ""

test.beforeAll(async ({ browser }) => {
  boot = await bootKanna({ seed: (home) => seedLongSession(home, 60) })
  const page = await browser.newPage()
  await page.goto(boot.baseUrl)
  await page.waitForSelector("[data-sidebar]", { state: "attached" })
  const imported = JSON.parse(await wsCommand(page, "import", { type: "sessions.importClaudeSession", sessionIds: [LONG_SESSION_ID] }))
  chatId = imported.result?.results?.[0]?.chatId ?? ""
  await page.close()
  if (!chatId) throw new Error(`import failed: ${JSON.stringify(imported)}`)
})

test.afterAll(async () => {
  await boot?.stop()
})

function sessionHeader(page: Page): Locator {
  return page.locator("header").filter({ has: page.getByRole("navigation", { name: "Session views" }) }).filter({ visible: true })
}

async function openLongChat(page: Page, viewport: { width: number; height: number }) {
  if (!boot) throw new Error("boot failed")
  await page.setViewportSize(viewport)
  await page.goto(`${boot.baseUrl}/chat/${chatId}`)
  await page.waitForFunction((selector) => {
    const el = document.querySelector(selector)
    return !!el && el.scrollHeight > el.clientHeight * 2
  }, SCROLLER)
}

async function topOf(locator: Locator): Promise<number> {
  const box = await locator.boundingBox()
  if (!box) throw new Error("not laid out")
  return box.y
}

for (const viewport of [{ width: 1440, height: 900 }, { width: 390, height: 844 }]) {
  test(`regression: at ${viewport.width} x ${viewport.height} scrolling on past the latest message does not push the top menu out of the pane or move the composer`, async ({ page }) => {
    await openLongChat(page, viewport)
    const navbar = page.locator("[data-chat-navbar]").filter({ visible: true })
    const composer = page.getByRole("textbox", { name: "Session input" })
    const scroller = page.locator(SCROLLER)
    await scroller.evaluate((el) => { el.scrollTop = el.scrollHeight })
    await expect.poll(() => scroller.evaluate((el) => el.scrollHeight - el.clientHeight - el.scrollTop)).toBeLessThanOrEqual(1)
    const navbarAt = await topOf(navbar)
    const composerAt = await topOf(composer)

    for (const target of [scroller, composer]) {
      await target.hover()
      await page.mouse.wheel(0, 400)
      await page.evaluate(async () => {
        for (let frame = 0; frame < 30; frame += 1) await new Promise((resolve) => { requestAnimationFrame(resolve) })
      })
      expect(await topOf(navbar)).toBe(navbarAt)
      expect(await topOf(composer)).toBe(composerAt)
    }
  })

  test(`at ${viewport.width} x ${viewport.height} the session's title and view tabs stay in place above the transcript from the latest message to the first`, async ({ page }) => {
    await openLongChat(page, viewport)
    const header = sessionHeader(page)
    await expect(header).toBeInViewport({ ratio: 1 })
    const pinnedAt = await topOf(header)
    const scroller = page.locator(SCROLLER)

    for (const position of ["middle", "start", "end"] as const) {
      await scroller.evaluate((el, to) => { el.scrollTop = to === "start" ? 0 : to === "end" ? el.scrollHeight : el.scrollHeight / 2 }, position)
      await expect(header).toBeInViewport({ ratio: 1 })
      expect(await topOf(header)).toBe(pinnedAt)
      const headerBox = await header.boundingBox()
      expect(await topOf(scroller)).toBeGreaterThanOrEqual((headerBox?.y ?? 0) + (headerBox?.height ?? 0))
    }

    await scroller.evaluate((el) => { el.scrollTop = el.scrollHeight / 2 })
    await header.getByRole("button", { name: "Activity" }).click()
    await expect(page.getByRole("region", { name: "Session activity" })).toBeVisible()
    expect(await topOf(header)).toBe(pinnedAt)
  })

  test(`at ${viewport.width} x ${viewport.height} the pinned header and the idle composer leave the transcript more than half of the pane: the title sits beside the project badge on at most two lines and the composer sits near the bottom edge`, async ({ page }) => {
    await openLongChat(page, viewport)
    const header = sessionHeader(page)
    const headerBox = await header.boundingBox()
    const titleBox = await header.getByRole("heading", { level: 2 }).boundingBox()
    const composerBox = await page.locator("[class*='@container/composer']").boundingBox()
    const scrollerBox = await page.locator(SCROLLER).boundingBox()
    if (!headerBox || !titleBox || !composerBox || !scrollerBox) throw new Error("not laid out")

    expect(headerBox.height).toBeLessThanOrEqual(110)
    expect(titleBox.height).toBeLessThanOrEqual(44)
    expect(composerBox.height).toBeLessThanOrEqual(110)
    expect(viewport.height - (composerBox.y + composerBox.height)).toBeLessThanOrEqual(28)
    expect(scrollerBox.height).toBeGreaterThan(viewport.height / 2)
  })
}

test("in a pane too short to hold both, the session header scrolls away with the transcript, and shrinking to that size keeps focus in the composer", async ({ page }) => {
  await openLongChat(page, { width: 640, height: 844 })
  const header = sessionHeader(page)
  await header.getByRole("button", { name: "Activity" }).click()
  await header.getByRole("button", { name: "Conversation" }).click()
  const composer = page.getByRole("textbox", { name: "Session input" })
  await composer.click()

  await page.setViewportSize({ width: 640, height: 400 })
  const scroller = page.locator(SCROLLER)
  await scroller.evaluate((el) => { el.scrollTop = 0 })
  await expect(scroller.getByRole("navigation", { name: "Session views" })).toBeAttached()
  await expect(composer).toBeFocused()

  await scroller.evaluate((el) => { el.scrollTop = el.scrollHeight })
  await expect(header).not.toBeInViewport()
})
