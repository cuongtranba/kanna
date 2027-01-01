import { test, expect, type Page } from "@playwright/test"
import { bootKanna, type KannaBoot } from "#e2e/boot.ts"
import { fixtureSessions, seedWorkspace } from "#e2e/workspace-fixture.ts"
import { wsCommand } from "#e2e/ws-command.ts"
import { takesTapsAtEdges, tapsLandOnItsEdges, type HitArea } from "#e2e/touch-target.ts"

const SESSIONS = fixtureSessions(0)
const SHORT_TITLE = "Review sidebar layout for the session rail"
const LONG_TITLE = SESSIONS.reduce((longest, session) => (session.title.length > longest.length ? session.title : longest), "")

let boot: KannaBoot | undefined
const chatIdByTitle = new Map<string, string>()

test.beforeAll(async ({ browser }) => {
  boot = await bootKanna({ seed: async (home) => { await seedWorkspace(home, 0) } })
  const page = await browser.newPage()
  await page.goto(boot.baseUrl)
  await page.waitForSelector("[data-sidebar]", { state: "attached" })
  const imported = JSON.parse(await wsCommand(page, "import", { type: "sessions.importClaudeSession", sessionIds: SESSIONS.map((session) => session.id) }))
  const results: Array<{ chatId?: string }> = imported.result?.results ?? []
  results.forEach((result, index) => { if (result.chatId) chatIdByTitle.set(SESSIONS[index].title, result.chatId) })
  await page.close()
})

test.afterAll(async () => {
  await boot?.stop()
})

async function openChat(page: Page, title: string) {
  if (!boot) throw new Error("boot failed")
  const chatId = chatIdByTitle.get(title)
  if (!chatId) throw new Error(`no imported chat for ${title}`)
  await page.goto(`${boot.baseUrl}/chat/${chatId}`)
}


async function setSilenced(page: Page, silenced: boolean) {
  const navbar = page.locator("[data-chat-navbar]").filter({ visible: true })
  const note = navbar.getByRole("button", { name: "Unsilence notifications" }).filter({ visible: true })
  if (!silenced) {
    await note.click()
    await expect(note).toHaveCount(0)
    return
  }
  await navbar.getByRole("button", { name: "More actions" }).filter({ visible: true }).click()
  await page.getByRole("menuitem", { name: "Silence notifications" }).click()
  await expect(note).toHaveCount(1)
}

async function expectNoRestingStatus(page: Page) {
  const navbar = page.locator("[data-chat-navbar]").filter({ visible: true })
  await expect(navbar.getByRole("navigation", { name: "Breadcrumb" })).toBeVisible()
  await expect(navbar.locator("[data-session-status]")).toHaveCount(0)
  await expect(navbar.getByText("Idle", { exact: true })).toHaveCount(0)
}

for (const width of [390, 767, 768, 1440]) {
  for (const title of [SHORT_TITLE, LONG_TITLE]) {
    test(`at ${width} px the chat header shows no status for the resting chat "${title.slice(0, 24)}…", and silencing from More actions shows a Silenced note that unsilences`, async ({ page }) => {
      await page.setViewportSize({ width, height: 844 })
      await openChat(page, title)
      await expectNoRestingStatus(page)
      const navbar = page.locator("[data-chat-navbar]").filter({ visible: true })
      for (const button of await navbar.getByRole("button").filter({ visible: true }).all()) {
        const box = await button.boundingBox()
        expect(box && box.x + box.width).toBeLessThanOrEqual(width)
      }
      await setSilenced(page, true)
      for (const button of await navbar.getByRole("button").filter({ visible: true }).all()) {
        const box = await button.boundingBox()
        expect(box && box.x + box.width).toBeLessThanOrEqual(width)
      }
      await setSilenced(page, false)
    })
  }
}

async function expectReachable(page: Page, name: string) {
  const navbar = page.locator("[data-chat-navbar]").filter({ visible: true })
  if ((await navbar.getByRole("button", { name, exact: true }).filter({ visible: true }).count()) === 1) return
  await navbar.getByRole("button", { name: "More actions" }).filter({ visible: true }).click()
  await expect(page.getByRole("menuitem", { name })).toBeVisible()
  await page.keyboard.press("Escape")
}

for (const width of [651, 680, 720, 768, 800]) {
  test(`at ${width} px the chat header keeps the project name readable with 9px between its items, shows the Home crumb's label at the prototype's 34px height while it still takes a 44 px tap, and every control is reachable`, async ({ page }) => {
    await page.setViewportSize({ width, height: 844 })
    await openChat(page, SHORT_TITLE)
    await expectNoRestingStatus(page)
    const header = page.locator("[data-chat-navbar] header").filter({ visible: true })
    const layout = await header.evaluate((element) => {
      const project = element.querySelector("nav [aria-current=page] [data-active-destination]")
      return {
        gap: getComputedStyle(element).columnGap,
        overflow: element.scrollWidth - element.clientWidth,
        projectWidth: project ? project.getBoundingClientRect().width : 0,
      }
    })
    expect(layout.gap).toBe("9px")
    expect(layout.overflow).toBeLessThanOrEqual(0)
    expect(layout.projectWidth).toBeGreaterThanOrEqual(64)
    const home = header.getByRole("button", { name: "Home" })
    await expect(home).toBeVisible()
    await expect(home.getByText("Home", { exact: true })).toBeVisible()
    const homeBox = await home.boundingBox()
    expect(homeBox && Math.round(homeBox.height)).toBe(34)
    await takesTapsAtEdges(home)
    for (const button of await header.getByRole("button").filter({ visible: true }).all()) {
      const box = await button.boundingBox()
      expect(box && box.x + box.width).toBeLessThanOrEqual(width)
    }
    for (const name of ["Silence notifications", "Toggle terminal", "New session"]) await expectReachable(page, name)
  })
}

test("at 390 px the chat header shows the Home crumb's label beside a readable project name and no resting status, and Public link and Inspector move into More actions: Public link opens the share popover under the menu button with focus inside, and Escape hands focus back to it", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 })
  await openChat(page, SHORT_TITLE)
  const header = page.locator("[data-chat-navbar] header").filter({ visible: true })
  const crumbs = header.getByRole("navigation", { name: "Breadcrumb" })
  const home = crumbs.getByRole("button", { name: "Home" })
  await expect(home).toBeVisible()
  expect(await home.getByText("Home", { exact: true }).evaluate((label) => label.getBoundingClientRect().width)).toBeGreaterThanOrEqual(30)
  await takesTapsAtEdges(home)
  const project = crumbs.locator("[data-active-destination]")
  expect(await project.evaluate((label) => label.getBoundingClientRect().width)).toBeGreaterThanOrEqual(64)
  await expectNoRestingStatus(page)
  await expect(header.getByRole("button", { name: "Public link" })).toHaveCount(0)
  await expect(header.getByRole("button", { name: /^Inspector/ })).toHaveCount(0)

  const more = header.getByRole("button", { name: "More actions" })
  await more.click()
  await page.getByRole("menuitem", { name: "Public link" }).click()
  const popover = page.getByRole("dialog").filter({ has: page.getByRole("button", { name: "Create share link" }) })
  await expect(popover).toBeVisible()
  await expect(page.getByRole("menu")).toHaveCount(0)
  const moreBox = await more.boundingBox()
  const popoverBox = await popover.boundingBox()
  if (!moreBox || !popoverBox) throw new Error("missing layout boxes")
  expect(popoverBox.y).toBeGreaterThanOrEqual(moreBox.y + moreBox.height)
  expect(popoverBox.x + popoverBox.width).toBeLessThanOrEqual(390)
  await expect.poll(() => popover.evaluate((element) => element.contains(document.activeElement))).toBe(true)
  await page.keyboard.press("Escape")
  await expect(popover).toHaveCount(0)
  await expect(more).toBeFocused()

  await more.click()
  await page.getByRole("menuitem", { name: /^Inspector/ }).click()
  await expect(page.getByRole("region", { name: "Inspector" })).toBeVisible()
})

function overlaps(a: HitArea, b: HitArea) {
  return Math.min(a.right, b.right) - Math.max(a.left, b.left) > 0.5 && Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top) > 0.5
}

for (const width of [390, 767, 768, 800, 801]) {
  test(`at ${width} px with the longest title each chat header button takes taps up to its own edges, no two hit areas overlap, and Tab reaches every one with a visible focus ring`, async ({ page }) => {
    test.fail(process.platform === "linux" && width === 390, "known bug on Linux: the Home crumb covers the edge of Open sidebar")
    await page.setViewportSize({ width, height: 844 })
    await openChat(page, LONG_TITLE)
    const header = page.locator("[data-chat-navbar] header").filter({ visible: true })
    await expect(header).toBeVisible()
    const buttons = await header.locator("button, [role=combobox]").filter({ visible: true }).all()
    expect(buttons.length).toBeGreaterThan(1)
    const names = await Promise.all(buttons.map((button) => button.evaluate((element) => element.getAttribute("aria-label") ?? element.getAttribute("title") ?? element.textContent ?? "")))
    const areas: HitArea[] = []
    for (const button of buttons) areas.push(await tapsLandOnItsEdges(button))
    for (let i = 0; i < areas.length; i += 1) {
      for (let j = i + 1; j < areas.length; j += 1) {
        const a = areas[i], b = areas[j]
        if (!a || !b) continue
        expect(overlaps(a, b), `${names[i]} and ${names[j]} share taps`).toBe(false)
      }
    }
    if (width <= 800) for (const name of ["Open sidebar", "Notifications"]) await takesTapsAtEdges(header.getByRole("button", { name, exact: true }))

    const reached = new Set<string>()
    await page.locator("body").focus()
    for (let step = 0; step < 400 && reached.size < buttons.length; step += 1) {
      await page.keyboard.press("Tab")
      const focused = await page.evaluate(() => {
        const element = document.activeElement
        const navbarHeader = element?.closest("[data-chat-navbar] header")
        if (!(element instanceof HTMLElement) || !navbarHeader) return null
        const paints = (style: CSSStyleDeclaration) => (style.outlineStyle !== "none" && parseFloat(style.outlineWidth) >= 2) || style.boxShadow !== "none"
        const ring = paints(getComputedStyle(element)) || paints(getComputedStyle(element, "::before")) || paints(getComputedStyle(element, "::after"))
        return { name: element.getAttribute("aria-label") ?? element.getAttribute("title") ?? element.textContent ?? "", ring, visible: element.matches(":focus-visible") }
      })
      if (!focused) continue
      expect(focused.visible, `${focused.name} is :focus-visible`).toBe(true)
      expect(focused.ring, `${focused.name} paints a focus ring`).toBe(true)
      reached.add(focused.name)
    }
    expect([...reached].sort()).toEqual([...names].sort())
  })
}

test("the Inspector toggle stays in the chat header while the Inspector it opened narrows the chat pane at 1440 px, so the same button closes it, and it is still in the header at 720 px", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 })
  await openChat(page, SHORT_TITLE)
  const toggle = page.getByRole("button", { name: /^Inspector\b/ })
  const inspector = page.getByRole("region", { name: "Inspector" })
  await expect(toggle).toHaveAttribute("aria-pressed", "false")
  await toggle.click()
  await expect(inspector).toBeVisible()
  await expect(toggle).toHaveAttribute("aria-pressed", "true")
  await toggle.click()
  await expect(inspector).toHaveCount(0)
  await expect(toggle).toHaveAttribute("aria-pressed", "false")

  await page.setViewportSize({ width: 720, height: 900 })
  await expect(toggle).toBeInViewport()
  await toggle.click()
  await expect(inspector).toBeVisible()
})
