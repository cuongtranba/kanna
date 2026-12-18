import { test, expect, type Page } from "@playwright/test"
import { bootKanna, type KannaBoot } from "./boot"
import { seedWorkspace } from "./workspace-fixture"

let boot: KannaBoot | undefined

test.use({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true })

test.beforeAll(async () => {
  boot = await bootKanna({ seed: async (home) => { await seedWorkspace(home, 0) } })
})

test.afterAll(async () => {
  await boot?.stop()
})

function pageHeader(page: Page) {
  return page.locator("header").filter({ has: page.getByRole("navigation", { name: "Breadcrumb" }) })
}

async function openFromRail(page: Page, destination: string) {
  await pageHeader(page).getByRole("button", { name: "Open sidebar" }).click()
  await page.getByRole("navigation", { name: "Workspace" }).getByRole("button", { name: destination }).click()
  if (destination === "Automations") {
    await page.getByRole("dialog", { name: "Automations" }).getByRole("button", { name: "Manage automation pages" }).click()
    await page.getByRole("navigation", { name: "Automation pages" }).getByRole("link", { name: "Automations", exact: true }).click()
  }
  await expect(page.getByRole("navigation", { name: "Workspace" })).toBeHidden()
}

test("a phone shows one header naming the active destination in full, with every tab one switcher away", async ({ page }) => {
  if (!boot) throw new Error("boot failed")
  await page.goto(boot.baseUrl)
  await openFromRail(page, "Projects")
  await openFromRail(page, "Automations")

  const header = pageHeader(page)
  await expect(header).toHaveCount(1)
  await expect(page.locator("[data-pane-tab-strip]")).toHaveCount(0)
  await expect(page.getByRole("button", { name: "Open sidebar" })).toHaveCount(1)
  await expect(header.locator("[data-active-destination]")).toHaveText("Automations")
  const headerBox = await header.boundingBox()
  const headingBox = await page.getByRole("heading", { name: "Automations", level: 1 }).boundingBox()
  if (!headerBox || !headingBox) throw new Error("missing layout boxes")
  expect(headingBox.y - (headerBox.y + headerBox.height)).toBeLessThan(64)

  const trigger = header.getByRole("button", { name: /^Switch tab, \d+ open$/ })
  for (const control of [header.getByRole("button", { name: "Open sidebar" }), trigger]) {
    const box = await control.boundingBox()
    expect(box?.height ?? 0).toBeGreaterThanOrEqual(44)
    expect(box?.width ?? 0).toBeGreaterThanOrEqual(44)
  }
  const openCount = Number((await trigger.getAttribute("aria-label"))?.match(/\d+/)?.[0])
  expect(openCount).toBeGreaterThan(1)
  await trigger.click()
  const tabs = page.locator("[data-phone-tab-list] [data-tab-id]")
  await expect(tabs).toHaveCount(openCount)
  await expect(tabs.filter({ hasText: "Automations" })).toHaveAttribute("aria-current", "page")
  const other = tabs.and(page.locator(":not([aria-current])")).first()
  const otherName = (await other.textContent()) ?? ""
  expect(otherName.length).toBeGreaterThan(0)
  await other.click()
  await expect(header.getByRole("navigation", { name: "Breadcrumb" })).toContainText(otherName)
  await expect(header.locator("[data-active-destination]")).not.toHaveText("Automations")
  await expect(page.locator("[data-phone-tab-list]")).toHaveCount(0)
})

test("on a phone the Automations dialog replaces the drawer instead of stacking on it, and Escape hands focus to the visible sidebar opener", async ({ page }) => {
  if (!boot) throw new Error("boot failed")
  await page.goto(boot.baseUrl)
  const opener = pageHeader(page).getByRole("button", { name: "Open sidebar" })
  await opener.click()
  await page.getByRole("navigation", { name: "Workspace" }).getByRole("button", { name: "Automations" }).click()
  const dialog = page.getByRole("dialog", { name: "Automations" })
  await expect(dialog).toBeVisible()
  await expect(page.getByRole("navigation", { name: "Workspace" })).toBeHidden()
  await expect(page.getByRole("dialog", { name: "Workspace navigation" })).toHaveCount(0)
  const manage = dialog.getByRole("button", { name: "Manage automation pages" })
  await dialog.evaluate((node) => Promise.all(node.getAnimations({ subtree: true }).map((animation) => animation.finished)))
  const tapsWithin44px = await manage.evaluate((element) => {
    const rect = element.getBoundingClientRect()
    const x = rect.left + rect.width / 2
    const y = rect.top + rect.height / 2
    return [[x, y - 21.5], [x, y + 21.5], [x - 21.5, y], [x + 21.5, y]].every(([px, py]) => {
      const hit = document.elementFromPoint(px ?? 0, py ?? 0)
      return hit !== null && element.contains(hit)
    })
  })
  expect(tapsWithin44px).toBe(true)
  await manage.focus()
  await page.keyboard.press("Enter")
  const pages = page.getByRole("navigation", { name: "Automation pages" })
  await expect(pages.getByRole("link")).toHaveCount(4)
  await page.keyboard.press("Escape")
  await expect(pages).toHaveCount(0)
  await expect(dialog).toBeVisible()
  await expect(manage).toBeFocused()
  await page.keyboard.press("Escape")
  await expect(dialog).toBeHidden()
  await expect(opener).toBeFocused()
})

test("the phone tab switcher works from the keyboard alone", async ({ page }) => {
  if (!boot) throw new Error("boot failed")
  await page.goto(boot.baseUrl)
  await openFromRail(page, "Projects")

  const header = pageHeader(page)
  await header.getByRole("button", { name: /^Switch tab, \d+ open$/ }).focus()
  await page.keyboard.press("Enter")
  const target = page.locator("[data-phone-tab-list] [data-tab-id]:not([aria-current])").first()
  await expect(target).toBeVisible()
  const targetName = (await target.textContent()) ?? ""
  for (let step = 0; step < 8; step += 1) {
    if (await target.evaluate((row) => row === document.activeElement)) break
    await page.keyboard.press("Tab")
  }
  await expect(target).toBeFocused()
  await page.keyboard.press("Enter")
  await expect(header.getByRole("navigation", { name: "Breadcrumb" })).toContainText(targetName)
  await expect(header.locator("[data-active-destination]")).not.toHaveText("Projects")
  await expect(page.locator("[data-phone-tab-list]")).toHaveCount(0)
})

test("on a phone the New project dialog keeps a 44px tap target on Create, which stays disabled until a name is typed", async ({ page }) => {
  if (!boot) throw new Error("boot failed")
  await page.goto(boot.baseUrl)
  await openFromRail(page, "Projects")
  await page.getByRole("button", { name: "New project" }).first().click()
  const dialog = page.getByRole("dialog", { name: "New project" })
  await expect(dialog).toBeVisible()
  await dialog.evaluate((node) => Promise.all(node.getAnimations({ subtree: true }).map((animation) => animation.finished)))
  const create = dialog.getByRole("button", { name: "Create project" })
  await expect(create).toBeDisabled()
  await dialog.getByRole("textbox", { name: "Project name" }).fill("tap target")
  await expect(create).toBeEnabled()
  const tapsWithin44px = await create.evaluate((element) => {
    const rect = element.getBoundingClientRect()
    const x = rect.left + rect.width / 2
    const y = rect.top + rect.height / 2
    return [[x, y - 21.5], [x, y + 21.5]].every(([px, py]) => {
      const hit = document.elementFromPoint(px ?? 0, py ?? 0)
      return hit !== null && element.contains(hit)
    })
  })
  expect(tapsWithin44px).toBe(true)
  await page.keyboard.press("Escape")
  await expect(dialog).toBeHidden()
})
