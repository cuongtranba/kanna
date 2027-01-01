import { test, expect, type Page } from "@playwright/test"
import { bootKanna, type KannaBoot } from "#e2e/boot.ts"
import { PLAN_MARK } from "#e2e/fixture-agent/index.ts"
import { fixtureSessions, seedWorkspace } from "#e2e/workspace-fixture.ts"
import { wsCommand } from "#e2e/ws-command.ts"

const ACTIONS = ["Approve", "Approve & Clear", "Suggest Edits"]
const JUMP = "Scroll to latest message"
const SCROLLER = "[data-transcript-scroller]"

let boot: KannaBoot | undefined
let chatId = ""

test.use({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true })

test.beforeAll(async ({ browser }) => {
  boot = await bootKanna({ seed: async (home) => { await seedWorkspace(home, 0) }, agent: "fixture" })
  const page = await browser.newPage()
  await page.goto(boot.baseUrl)
  await page.waitForSelector("[data-sidebar]", { state: "attached" })
  const [session] = fixtureSessions(0)
  const imported = JSON.parse(await wsCommand(page, "import", { type: "sessions.importClaudeSession", sessionIds: [session?.id] }))
  chatId = imported.result?.results?.[0]?.chatId ?? ""
  if (!chatId) throw new Error(`import failed: ${JSON.stringify(imported)}`)
  await page.goto(`${boot.baseUrl}/chat/${chatId}`)
  const input = page.getByRole("textbox", { name: "Session input" })
  await input.click()
  await page.keyboard.type(`${PLAN_MARK} Plan the sidebar change`)
  await page.getByRole("button", { name: "Send message" }).click()
  await expect(page.getByRole("button", { name: "Approve & Clear" })).toBeVisible()
  await page.close()
})

test.afterAll(async () => {
  await boot?.stop()
})

interface Box { top: number; bottom: number; left: number; right: number }

async function box(page: Page, name: string): Promise<Box> {
  const rect = await page.getByRole("button", { name, exact: true }).last().evaluate((el) => {
    const r = el.getBoundingClientRect()
    return { top: r.top, bottom: r.bottom, left: r.left, right: r.right }
  })
  return rect
}

async function scrollerBox(page: Page): Promise<Box> {
  return await page.locator(SCROLLER).evaluate((el) => {
    const r = el.getBoundingClientRect()
    return { top: r.top, bottom: r.bottom, left: r.left, right: r.right }
  })
}

async function hitsItself(page: Page, name: string): Promise<boolean> {
  return await page.getByRole("button", { name, exact: true }).last().evaluate((el) => {
    const r = el.getBoundingClientRect()
    const hit = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2)
    return hit !== null && el.contains(hit)
  })
}

function drawnPart(action: Box, view: Box): Box | null {
  const top = Math.max(action.top, view.top)
  const bottom = Math.min(action.bottom, view.bottom)
  return bottom > top ? { ...action, top, bottom } : null
}

function overlaps(a: Box, b: Box): boolean {
  return a.left < b.right && b.left < a.right && a.top < b.bottom && b.top < a.bottom
}

for (const [width, height] of [[390, 740], [320, 568]]) {
  test(`at ${width}px wide the composer and the jump to latest never cover a plan decision: every action is hit where it is drawn and Tab brings each one fully into view`, async ({ page }) => {
    if (!boot) throw new Error("boot failed")
    await page.setViewportSize({ width, height })
    await page.goto(`${boot.baseUrl}/chat/${chatId}`)
    await expect(page.getByRole("button", { name: "Approve & Clear" })).toBeVisible()
    await page.locator(SCROLLER).evaluate((el) => { el.scrollTop = 0 })
    await expect(page.getByRole("button", { name: JUMP })).toBeVisible()

    const composer = await page.getByRole("textbox", { name: "Session input" }).evaluate((el) => {
      const r = el.closest("form")?.getBoundingClientRect() ?? el.getBoundingClientRect()
      return { top: r.top, bottom: r.bottom, left: r.left, right: r.right }
    })
    const scroller = await scrollerBox(page)
    const jump = await box(page, JUMP)
    expect(scroller.bottom).toBeLessThanOrEqual(composer.top + 0.5)
    expect(scroller.bottom).toBeLessThanOrEqual(jump.top + 0.5)

    for (const name of ACTIONS) {
      const action = await box(page, name)
      const visible = action.bottom > scroller.top && action.top < scroller.bottom
      if (visible) expect(await hitsItself(page, name)).toBe(true)
      const drawn = drawnPart(action, scroller)
      if (drawn) expect(overlaps(drawn, jump)).toBe(false)
    }

    for (const name of ACTIONS) {
      const target = page.getByRole("button", { name, exact: true }).last()
      for (let step = 0; step < 80; step += 1) {
        if (await target.evaluate((el) => el === document.activeElement)) break
        await page.keyboard.press("Tab")
      }
      await expect(target).toBeFocused()
      const action = await box(page, name)
      const view = await scrollerBox(page)
      expect(action.top).toBeGreaterThanOrEqual(view.top - 0.5)
      expect(action.bottom).toBeLessThanOrEqual(view.bottom + 0.5)
      expect(await hitsItself(page, name)).toBe(true)
    }
    await expect(page.getByRole("button", { name: "Approve & Clear" })).toBeVisible()
  })
}

test("at 1024px wide the transcript keeps its size when the jump to latest appears, so nothing moves while reading", async ({ browser }) => {
  if (!boot) throw new Error("boot failed")
  const context = await browser.newContext({ viewport: { width: 1024, height: 768 } })
  const page = await context.newPage()
  await page.goto(`${boot.baseUrl}/chat/${chatId}`)
  await expect(page.getByRole("button", { name: "Approve & Clear" })).toBeAttached()
  const jump = page.getByRole("button", { name: JUMP })
  await page.locator(SCROLLER).evaluate((el) => { el.scrollTop = el.scrollHeight })
  await expect(jump).toHaveCount(0)
  const atEnd = await scrollerBox(page)

  await page.locator(SCROLLER).evaluate((el) => { el.scrollTop = 0 })
  await expect(jump).toBeVisible()
  expect(await scrollerBox(page)).toEqual(atEnd)
  await context.close()
})
