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

async function openFromRail(page: Page, destination: string) {
  await page.locator("[data-pane-tab-strip]").getByRole("button", { name: "Open sidebar" }).click()
  await page.getByRole("navigation", { name: "Workspace" }).getByRole("button", { name: destination }).click()
  await expect(page.getByRole("navigation", { name: "Workspace" })).toBeHidden()
}

test("a phone shows one header naming the active destination in full, with every tab one switcher away", async ({ page }) => {
  if (!boot) throw new Error("boot failed")
  await page.goto(boot.baseUrl)
  await openFromRail(page, "Projects")
  await openFromRail(page, "Automations")

  const header = page.locator("[data-pane-tab-strip]")
  await expect(header).toHaveCount(1)
  await expect(page.getByRole("button", { name: "Open sidebar" })).toHaveCount(1)
  await expect(header.locator("[data-active-destination]")).toHaveText("Automations")
  const headerBox = await header.boundingBox()
  const headingBox = await page.getByRole("heading", { name: "Automations", level: 1 }).boundingBox()
  if (!headerBox || !headingBox) throw new Error("missing layout boxes")
  expect(headingBox.y - (headerBox.y + headerBox.height)).toBeLessThan(64)

  const trigger = header.getByRole("button", { name: /^Switch tab, \d+ open$/ })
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
  await expect(header.locator("[data-active-destination]")).toHaveText(otherName)
  await expect(page.locator("[data-phone-tab-list]")).toHaveCount(0)
})

test("the phone tab switcher works from the keyboard alone", async ({ page }) => {
  if (!boot) throw new Error("boot failed")
  await page.goto(boot.baseUrl)
  await openFromRail(page, "Projects")

  const header = page.locator("[data-pane-tab-strip]")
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
  await expect(header.locator("[data-active-destination]")).toHaveText(targetName)
  await expect(page.locator("[data-phone-tab-list]")).toHaveCount(0)
})
