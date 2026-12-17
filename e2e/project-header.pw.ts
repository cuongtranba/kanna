import { test, expect, type Page } from "@playwright/test"
import { bootKanna, type KannaBoot } from "./boot"
import { fixtureSessions, seedWorkspace } from "./workspace-fixture"
import { wsCommand } from "./ws-command"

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
  await page.getByRole("button", { name: "Display options" }).focus()
  await page.keyboard.press("Enter")
  await expect(page.getByRole("radio", { name: "Newest first" })).toBeFocused()
  await page.keyboard.press("ArrowDown")
  await expect(page.getByRole("radio", { name: "Oldest first" })).toBeChecked()
  await page.keyboard.press("Escape")
  await expect.poll(() => sessionRows(page)).toEqual([...newest].reverse())

  await showSection(page, "Changes", "click")
  await breadcrumb(page).getByRole("button", { name: "Projects" }).focus()
  await page.keyboard.press("Enter")
  await expect(page).toHaveURL(/\/projects$/)
  await openProject(page, "~/work/alpha/kanna-app", "click")
  await expect(composer(page)).toHaveValue("Alpha keyboard draft")
})

test("by touch on a phone, header New session keeps each same-named project's own draft, and Display options offers order only", async ({ browser }) => {
  const context = await browser.newContext({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true })
  const page = await context.newPage()
  try {
    await page.goto(`${boot.baseUrl}/projects`)
    await openProject(page, "~/work/beta/kanna-app", "tap")
    await composer(page).fill("Beta touch draft")
    await showSection(page, "Sessions", "tap")
    const newest = await sessionRows(page)
    await page.getByRole("button", { name: "Display options" }).tap()
    await expect(page.getByRole("radio", { name: "Compact rows" })).toBeHidden()
    await page.getByText("Oldest first", { exact: true }).tap()
    await expect.poll(() => sessionRows(page)).toEqual([...newest].reverse())
    await page.keyboard.press("Escape")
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
