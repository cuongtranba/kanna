import { test, expect, type Locator, type Page } from "@playwright/test"
import { bootKanna, type KannaBoot } from "#e2e/boot.ts"
import { fixtureSessions, seedWorkspace } from "#e2e/workspace-fixture.ts"
import { wsCommand } from "#e2e/ws-command.ts"

let boot: KannaBoot

test.beforeAll(async ({ browser }) => {
  boot = await bootKanna({ seed: async (home) => { await seedWorkspace(home, 0) }, agent: "disabled" })
  const page = await browser.newPage()
  await page.goto(boot.baseUrl)
  await page.waitForSelector("[data-sidebar]", { state: "attached" })
  const sessions = fixtureSessions(0)
  const imported = JSON.parse(await wsCommand(page, "import", { type: "sessions.importClaudeSession", sessionIds: sessions.map((session) => session.id) }))
  expect(imported.result?.results ?? []).toHaveLength(sessions.length)
  await page.close()
})

test.afterAll(async () => {
  await boot?.stop()
})

function composer(page: Page) {
  return page.getByRole("region", { name: "Start a session" }).getByRole("textbox", { name: "What should the session do?" })
}

function sections(page: Page) {
  return page.getByRole("navigation", { name: "Project sections" })
}

function breadcrumb(page: Page) {
  return page.getByRole("navigation", { name: "Breadcrumb" })
}

async function displayOptionsFitsChips(page: Page) {
  const chip = page.getByRole("group", { name: "Filter sessions" }).getByRole("button").first()
  const [chipBox, buttonBox] = [await chip.boundingBox(), await page.getByRole("button", { name: "Display options" }).boundingBox()]
  if (!chipBox || !buttonBox) throw new Error("filter row is not laid out")
  expect(buttonBox.height).toBeLessThanOrEqual(chipBox.height + 0.5)
}

async function expectFocusRing(target: Locator, shown: boolean, where = "") {
  expect(await target.evaluate((element) => element.matches(":focus-visible")), `focus ring on ${where}`).toBe(shown)
  await expect(target).toHaveCSS("outline-style", shown ? "solid" : "none")
}

function sessionRows(page: Page) {
  return page.locator("[data-session-row]").evaluateAll((rows) => rows.map((row) => row.getAttribute("data-session-row") ?? ""))
}

async function openProject(page: Page, path: string, activate: "click" | "tap") {
  const row = page.locator('[data-directory-result^="project:"]').filter({ hasText: path })
  if (activate === "tap") await row.tap()
  else await row.click()
  await expect(breadcrumb(page).locator('[aria-current="page"]')).toBeVisible()
}

async function showSection(page: Page, name: "Overview" | "Sessions" | "Changes", activate: "click" | "tap") {
  const button = sections(page).getByRole("button", { name })
  if (activate === "tap") await button.tap()
  else await button.click()
  await expect(button).toHaveAttribute("aria-current", "page")
}

test("with the keyboard, header New session returns to this project's Overview with its draft focused, the breadcrumb goes back to Projects, and Oldest first reverses the list", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 })
  await page.goto(`${boot.baseUrl}/projects`)
  await openProject(page, "~/work/alpha/kanna-app", "click")
  await expect(breadcrumb(page).locator('[aria-current="page"]')).toHaveText("kanna-app · alpha")
  await composer(page).fill("Alpha keyboard draft")
  const total = await page.getByRole("button", { name: /^View all \d+$/ }).textContent()

  await showSection(page, "Sessions", "click")
  await page.locator("[data-project-new-session]").focus()
  await page.keyboard.press("Enter")
  await expect(sections(page).getByRole("button", { name: "Overview" })).toHaveAttribute("aria-current", "page")
  await expect(composer(page)).toBeFocused()
  await expect(composer(page)).toHaveValue("Alpha keyboard draft")
  await expect(page.getByRole("button", { name: /^View all \d+$/ })).toHaveText(total ?? "")

  await showSection(page, "Sessions", "click")
  const newest = await sessionRows(page)
  expect(newest.length).toBeGreaterThan(1)
  await displayOptionsFitsChips(page)
  const displayOptions = page.getByRole("button", { name: "Display options" })
  const options = page.getByRole("dialog", { name: "Display options" })
  await displayOptions.focus()
  await page.keyboard.press("Enter")
  await expect(options.getByRole("button", { name: "Close" })).toBeFocused()
  await expectFocusRing(options.getByRole("button", { name: "Close" }), true)
  await page.keyboard.press("Tab")
  await expect(options.getByRole("button", { name: "Show oldest first" })).toBeFocused()
  await page.keyboard.press("Enter")
  await expect(options).toBeHidden()
  await expect(displayOptions).toBeFocused()
  await expect.poll(() => sessionRows(page)).toEqual([...newest].reverse())
  await page.keyboard.press("Enter")
  await expect(options.getByRole("button", { name: "Close" })).toBeFocused()
  await expect(options.getByRole("button", { name: "Show newest first" })).toBeVisible()
  await page.keyboard.press("Escape")
  await expect(options).toBeHidden()
  await expect(displayOptions).toBeFocused()

  await showSection(page, "Changes", "click")
  await breadcrumb(page).getByRole("button", { name: "Projects" }).focus()
  await page.keyboard.press("Enter")
  await expect(page).toHaveURL(/\/projects$/)
  await openProject(page, "~/work/alpha/kanna-app", "click")
  await expect(composer(page)).toHaveValue("Alpha keyboard draft")
})

test("a dialog opened from the keyboard starts on its Close with a visible ring, Tab keeps focus inside the dialog, and Escape hands focus back to the button that opened it", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 })
  await page.goto(`${boot.baseUrl}/projects`)
  await openProject(page, "~/work/alpha/kanna-app", "click")
  const openers = [
    { opener: page.getByRole("button", { name: "Attention queue" }), dialog: page.getByRole("dialog", { name: "Needs you" }) },
    { opener: page.getByRole("navigation", { name: "Workspace" }).getByRole("button", { name: /^Automations/ }), dialog: page.getByRole("dialog", { name: "Automations" }) },
  ]
  for (const { opener, dialog } of openers) {
    for (let i = 0; i < 80 && !(await opener.evaluate((element) => element === document.activeElement)); i += 1) await page.keyboard.press("Tab")
    await expect(opener).toBeFocused()
    await page.keyboard.press("Enter")
    const close = dialog.getByRole("button", { name: "Close" })
    await expect(close).toBeFocused()
    await expectFocusRing(close, true, await dialog.getAttribute("aria-labelledby") ?? "")
    await page.keyboard.press("Tab")
    expect(await dialog.evaluate((element) => element.contains(document.activeElement))).toBe(true)
    await page.keyboard.press("Escape")
    await expect(dialog).toBeHidden()
    await expect(opener).toBeFocused()
  }
})

test("on a phone the Display options Close sits in the title row and still takes a 44 px touch, and tapping it closes the dialog", async ({ browser }) => {
  const context = await browser.newContext({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true })
  const page = await context.newPage()
  try {
    await page.goto(`${boot.baseUrl}/projects`)
    await openProject(page, "~/work/beta/kanna-app", "tap")
    await showSection(page, "Sessions", "tap")
    await displayOptionsFitsChips(page)
    await page.getByRole("button", { name: "Display options" }).tap()
    const options = page.getByRole("dialog", { name: "Display options" })
    const close = options.getByRole("button", { name: "Close" })
    await expect(close).toBeFocused()
    await expectFocusRing(close, false)
    const heading = options.getByRole("heading", { name: "Display options" })
    const [titleBox, rowBox, closeBox] = [await heading.boundingBox(), await heading.locator("xpath=..").boundingBox(), await close.boundingBox()]
    if (!titleBox || !rowBox || !closeBox) throw new Error("dialog title row has no box")
    expect(Math.abs(closeBox.y - rowBox.y)).toBeLessThan(1)
    expect(closeBox.height).toBeLessThanOrEqual(rowBox.height + 0.5)
    expect(Math.abs(titleBox.y + titleBox.height / 2 - (closeBox.y + closeBox.height / 2))).toBeLessThan(1)
    const centre = { x: closeBox.x + closeBox.width / 2, y: closeBox.y + closeBox.height / 2 }
    const reached = await close.evaluate((element, points) => points.every((point) => {
      const hit = document.elementFromPoint(point.x, point.y)
      return hit !== null && element.contains(hit)
    }), [{ x: centre.x, y: centre.y - 21 }, { x: centre.x, y: centre.y + 21 }, { x: centre.x - 21, y: centre.y }])
    expect(reached).toBe(true)
    await page.touchscreen.tap(centre.x, centre.y + 20)
    await expect(options).toBeHidden()
  } finally {
    await context.close()
  }
})

test("by touch on a phone, header New session keeps each same-named project's own draft, and Display options reorders and tightens rows that stay 44 px tall", async ({ browser }) => {
  const context = await browser.newContext({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true })
  const page = await context.newPage()
  try {
    await page.goto(`${boot.baseUrl}/projects`)
    await openProject(page, "~/work/beta/kanna-app", "tap")
    await composer(page).fill("Beta touch draft")
    await showSection(page, "Sessions", "tap")
    const newest = await sessionRows(page)
    await page.getByRole("button", { name: "Display options" }).tap()
    const options = page.getByRole("dialog", { name: "Display options" })
    await expect(options.getByRole("button", { name: "Show oldest first" })).toBeVisible()
    await expect(options.getByRole("button", { name: "Compact rows" })).toBeVisible()
    await options.getByRole("button", { name: "Show oldest first" }).tap()
    await expect(options).toBeHidden()
    await expect.poll(() => sessionRows(page)).toEqual([...newest].reverse())
    const firstRow = page.locator("[data-session-density] > li").first()
    const comfortableHeight = (await firstRow.boundingBox())?.height ?? 0
    await page.getByRole("button", { name: "Display options" }).tap()
    await options.getByRole("button", { name: "Compact rows" }).tap()
    await expect(page.locator("[data-session-density]")).toHaveAttribute("data-session-density", "compact")
    await expect.poll(async () => (await firstRow.boundingBox())?.height ?? 0).toBeLessThan(comfortableHeight)
    expect((await firstRow.boundingBox())?.height ?? 0).toBeGreaterThanOrEqual(44)
    await page.locator("[data-project-new-session]").tap()
    await expect(sections(page).getByRole("button", { name: "Overview" })).toHaveAttribute("aria-current", "page")
    await expect(composer(page)).toBeFocused()
    await expect(composer(page)).toHaveValue("Beta touch draft")

    await breadcrumb(page).getByRole("button", { name: "Projects" }).tap()
    await openProject(page, "~/work/alpha/kanna-app", "tap")
    await showSection(page, "Changes", "tap")
    await page.locator("[data-project-new-session]").tap()
    await expect(composer(page)).toBeFocused()
    await expect(composer(page)).toHaveValue("")
    await breadcrumb(page).getByRole("button", { name: "Projects" }).tap()
    await openProject(page, "~/work/beta/kanna-app", "tap")
    await expect(composer(page)).toHaveValue("Beta touch draft")
  } finally {
    await context.close()
  }
})
