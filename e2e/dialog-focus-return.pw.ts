import { test, expect, type Locator, type Page } from "@playwright/test"
import { bootKanna, type KannaBoot } from "#e2e/boot.ts"

let boot: KannaBoot | undefined

test.beforeAll(async () => {
  boot = await bootKanna()
})

test.afterAll(async () => {
  await boot?.stop()
})

const DESKTOP = { width: 1440, height: 900 }
const PHONE = { width: 390, height: 844 }

async function open(page: Page, path: string): Promise<void> {
  if (!boot) throw new Error("boot failed")
  await page.setViewportSize(DESKTOP)
  await page.goto(boot.baseUrl + path)
  await page.waitForSelector(".kanna-behind-modal")
}

async function narrowToPhone(page: Page): Promise<void> {
  await page.setViewportSize(PHONE)
  await expect.poll(() => page.evaluate(() => [...document.querySelectorAll("[data-drawer-opener]")].some((opener) => opener.getClientRects().length > 0))).toBe(true)
  await expect.poll(() => page.evaluate(() => {
    const dialog = [...document.querySelectorAll("[role=dialog]")].at(-1)
    if (!dialog || !dialog.contains(document.activeElement)) return false
    const settled = dialog.hasAttribute("data-e2e-seen")
    dialog.setAttribute("data-e2e-seen", "")
    return settled
  })).toBe(true)
}

async function focusOpener(opener: Locator): Promise<void> {
  const handle = await opener.elementHandle()
  if (!handle) throw new Error("opener missing")
  await handle.focus()
}

async function dismissByBackdrop(page: Page, how: "mouse" | "touch"): Promise<void> {
  const point = await page.evaluate(() => {
    const box = [...document.querySelectorAll("[role=dialog]")].at(-1)?.getBoundingClientRect()
    if (!box) return null
    const y = box.top >= innerHeight - box.bottom ? box.top / 2 : (box.bottom + innerHeight) / 2
    return [innerWidth / 2, y]
  })
  if (!point) throw new Error("no dialog to dismiss")
  const [x = 0, y = 0] = point
  if (how === "touch") await page.touchscreen.tap(x, y)
  else await page.mouse.click(x, y)
}

async function focused(page: Page): Promise<string> {
  return await page.evaluate(() => {
    const el = document.activeElement
    if (!el || el === document.body) return "body"
    return el.tagName.toLowerCase() + "[" + (el.getAttribute("aria-label") ?? (el.textContent ?? "").replace(/\s+/g, " ").trim()) + "] visible=" + String(el.getClientRects().length > 0)
  })
}

for (const dismiss of ["Escape", "backdrop"] as const) {
  test("closing New project with " + dismiss + " after the window narrows focuses the New project button that replaced its opener", async ({ page }) => {
    await open(page, "/projects")
    await focusOpener(page.getByRole("button", { name: "New project" }).filter({ visible: true }).first())
    await page.keyboard.press("Enter")
    await expect(page.getByRole("dialog", { name: "New project" })).toBeVisible()
    await narrowToPhone(page)
    if (dismiss === "Escape") await page.keyboard.press("Escape")
    else await dismissByBackdrop(page, "mouse")
    await expect(page.getByRole("dialog")).toHaveCount(0)
    await expect.poll(() => focused(page)).toBe("button[New project] visible=true")
  })

  test("closing Automations with " + dismiss + " after its rail button folds into the drawer focuses the drawer opener", async ({ page }) => {
    await open(page, "")
    await focusOpener(page.getByRole("button", { name: /^Automations/ }).filter({ visible: true }).first())
    await page.keyboard.press("Enter")
    await expect(page.getByRole("dialog", { name: "Automations" })).toBeVisible()
    await narrowToPhone(page)
    if (dismiss === "Escape") await page.keyboard.press("Escape")
    else await dismissByBackdrop(page, "mouse")
    await expect(page.getByRole("dialog")).toHaveCount(0)
    await expect.poll(() => focused(page)).toBe("button[Open sidebar] visible=true")
  })

  test("dismissing Search with " + dismiss + " after its opener folds into the drawer focuses the drawer opener", async ({ page }) => {
    await open(page, "")
    await focusOpener(page.getByRole("button", { name: /^Automations/ }).filter({ visible: true }).first())
    await page.keyboard.press("Control+k")
    await expect(page.getByRole("dialog", { name: "Search sessions" })).toBeVisible()
    await narrowToPhone(page)
    if (dismiss === "Escape") await page.keyboard.press("Escape")
    else await dismissByBackdrop(page, "mouse")
    await expect(page.getByRole("dialog")).toHaveCount(0)
    await expect.poll(() => focused(page)).toBe("button[Open sidebar] visible=true")
  })
}

async function twoPanesAtDrawerWidth(page: Page): Promise<{ left: Locator; right: Locator }> {
  if (!boot) throw new Error("boot failed")
  await page.setViewportSize(DESKTOP)
  await page.goto(boot.baseUrl + "/projects")
  await expect(page.getByRole("heading", { level: 1 }).first()).toBeVisible()
  await page.goto(boot.baseUrl)
  await expect(page.getByRole("tab", { name: "Projects" })).toBeVisible()
  await page.getByRole("tab", { name: "Projects" }).click()
  await page.keyboard.press("Meta+Control+d")
  await expect(page.locator("[data-pane-id]")).toHaveCount(2)
  await page.setViewportSize({ width: 800, height: 900 })
  await expect(page.getByRole("button", { name: "Open sidebar" }).filter({ visible: true })).toHaveCount(2)
  await expect(page.locator("[data-drawer]")).toHaveAttribute("inert", "")
  const right = page.locator("[data-pane-id]").filter({ has: page.getByRole("button", { name: "New stack", exact: true }) })
  const left = page.locator("[data-pane-id]").filter({ hasNot: page.getByRole("button", { name: "New stack", exact: true }) })
  return { left, right }
}

async function activate(target: Locator, how: "mouse" | "keyboard"): Promise<void> {
  if (how === "mouse") {
    await target.click()
    return
  }
  await expect(async () => {
    await target.focus()
    await expect(target).toBeFocused({ timeout: 250 })
  }).toPass()
  await target.page().keyboard.press("Enter")
}

for (const how of ["mouse", "keyboard"] as const) {
  test("with two panes at 800 px, Automations opened from a drawer that the right pane's New stack opened returns focus by " + how + " to the right pane's drawer opener, not the left one used earlier", async ({ page }) => {
    const { left, right } = await twoPanesAtDrawerWidth(page)
    const drawer = page.getByRole("dialog", { name: "Workspace navigation" })
    await activate(left.getByRole("button", { name: "Open sidebar" }), how)
    await expect(drawer).toBeVisible()
    await page.keyboard.press("Escape")
    await expect(drawer).toHaveCount(0)
    await expect(left.getByRole("button", { name: "Open sidebar" })).toBeFocused()
    await activate(right.getByRole("button", { name: "New stack", exact: true }), how)
    await expect(drawer).toBeVisible()
    await activate(drawer.getByRole("button", { name: /^Automations/ }), how)
    await expect(page.getByRole("dialog", { name: "Automations" })).toBeVisible()
    await page.keyboard.press("Escape")
    await expect(page.getByRole("dialog")).toHaveCount(0)
    await expect.poll(() => right.getByRole("button", { name: "Open sidebar" }).evaluate((element) => element === document.activeElement)).toBe(true)
  })
}

test.describe("on a touch screen", () => {
  test.use({ hasTouch: true })

  test("tapping the backdrop of New project after the window narrows focuses the New project button that replaced its opener", async ({ page }) => {
    await open(page, "/projects")
    await page.getByRole("button", { name: "New project" }).filter({ visible: true }).first().tap()
    await expect(page.getByRole("dialog", { name: "New project" })).toBeVisible()
    await narrowToPhone(page)
    await dismissByBackdrop(page, "touch")
    await expect(page.getByRole("dialog")).toHaveCount(0)
    await expect.poll(() => focused(page)).toBe("button[New project] visible=true")
  })

  test("closing New project at an unchanged width still returns focus to the opener itself", async ({ page }) => {
    await open(page, "/projects")
    const opener = page.getByRole("button", { name: "New project" }).filter({ visible: true }).first()
    await opener.tap()
    await expect(page.getByRole("dialog", { name: "New project" })).toBeVisible()
    await dismissByBackdrop(page, "touch")
    await expect(page.getByRole("dialog")).toHaveCount(0)
    await expect(opener).toBeFocused()
  })
})
