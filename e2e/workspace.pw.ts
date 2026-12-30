import { test, expect, type Page } from "@playwright/test"
import { bootKanna, type KannaBoot } from "#e2e/boot.ts"
import { fixtureSessions, seedWorkspace } from "#e2e/workspace-fixture.ts"
import { wsCommand } from "#e2e/ws-command.ts"

const SESSIONS = fixtureSessions(0)
const ALPHA_TITLE = "Review sidebar layout for the session rail"
const BETA_TITLE = "Review sidebar spacing on mobile"

let boot: KannaBoot | undefined
const chatIdByTitle = new Map<string, string>()

test.beforeAll(async ({ browser }) => {
  boot = await bootKanna({ seed: async (home) => { await seedWorkspace(home, 0) } })
  const page = await browser.newPage()
  await page.goto(boot.baseUrl)
  await page.waitForSelector("[data-sidebar]", { state: "attached" })
  const imported = JSON.parse(await wsCommand(page, "import", { type: "sessions.importClaudeSession", sessionIds: SESSIONS.map((session) => session.id) }))
  const results: Array<{ chatId?: string }> = imported.result?.results ?? []
  results.forEach((result, index) => {
    if (typeof result.chatId === "string") chatIdByTitle.set(SESSIONS[index].title, result.chatId)
  })
  await page.close()
  if (chatIdByTitle.size !== SESSIONS.length) throw new Error(`import failed: ${JSON.stringify(imported)}`)
})

test.afterAll(async () => {
  await boot?.stop()
})

function chatUrl(title: string): string {
  if (!boot) throw new Error("boot failed")
  return `${boot.baseUrl}/chat/${chatIdByTitle.get(title)}`
}

async function openSwitcherAndFind(page: Page, query: string): Promise<void> {
  await page.keyboard.press("ControlOrMeta+k")
  const search = page.getByRole("combobox")
  await expect(search).toBeFocused()
  await page.keyboard.type(query)
  await expect(search).toHaveValue(query)
}

test("the switcher finds a session in another project from the first keystrokes", async ({ page }) => {
  await page.goto(chatUrl(ALPHA_TITLE))
  await page.locator("[contenteditable='true']").first().waitFor()
  await openSwitcherAndFind(page, "spacing")
  const match = page.getByRole("option").filter({ hasText: BETA_TITLE })
  await expect(match).toContainText("kanna-app · beta")
  await page.keyboard.press("Enter")
  await expect(page).toHaveURL(chatUrl(BETA_TITLE))
})

test("a draft survives a detour to another project's session and back", async ({ page }) => {
  await page.goto(chatUrl(ALPHA_TITLE))
  const editor = page.locator("[contenteditable='true']").first()
  await editor.click()
  await page.keyboard.type("half-written reply")
  await openSwitcherAndFind(page, "spacing")
  await page.keyboard.press("Enter")
  await expect(page).toHaveURL(chatUrl(BETA_TITLE))
  await page.goBack()
  await expect(page).toHaveURL(chatUrl(ALPHA_TITLE))
  await expect(page.locator("[contenteditable='true']").first()).toContainText("half-written reply")
})

test("a project page keeps its filter through a visit to another project and Back, and survives a reload", async ({ page }) => {
  if (!boot) throw new Error("boot failed")
  await page.goto(boot.baseUrl)
  const workspaceNav = page.getByRole("navigation", { name: "Workspace" })
  await workspaceNav.getByRole("button", { name: "Projects" }).click()
  const saved = page.getByRole("region", { name: "Saved" })
  const alphaCard = saved.getByRole("button", { name: /kanna-app · alpha/ })
  const betaCard = saved.getByRole("button", { name: /kanna-app · beta/ })
  const alphaId = (await alphaCard.getAttribute("data-directory-result"))?.replace("project:", "")
  const betaId = (await betaCard.getAttribute("data-directory-result"))?.replace("project:", "")
  expect(alphaId).toBeTruthy()
  expect(betaId).toBeTruthy()
  expect(alphaId).not.toBe(betaId)
  await alphaCard.click()
  await expect(page).toHaveURL(new RegExp(`/projects/${alphaId}$`))
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("kanna-app · alpha")
  const composer = page.getByRole("textbox", { name: "What should the session do?" })
  await composer.fill("alpha-only draft")
  const sections = page.getByRole("navigation", { name: "Project sections" })
  await sections.getByRole("button", { name: "Sessions" }).click()
  const filters = page.locator("[data-session-filters]")
  await filters.getByRole("button", { name: /Idle/ }).click()
  const alphaSessionsUrl = page.url()
  await workspaceNav.getByRole("button", { name: "Projects" }).click()
  await betaCard.click()
  await expect(page).toHaveURL(new RegExp(`/projects/${betaId}$`))
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("kanna-app · beta")
  await expect(composer).toHaveText("")
  await page.goBack()
  await page.goBack()
  await expect(page).toHaveURL(alphaSessionsUrl)
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("kanna-app · alpha")
  await expect(filters.getByRole("button", { name: /Idle/ })).toHaveAttribute("aria-pressed", "true")
  await page.reload()
  await expect(page).toHaveURL(alphaSessionsUrl)
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("kanna-app · alpha")
  await expect(filters.getByRole("button", { name: /Idle/ })).toHaveAttribute("aria-pressed", "true")
  await expect(page.locator("[data-session-row]").first()).toBeVisible()
  await sections.getByRole("button", { name: "Overview" }).click()
  await expect(page).toHaveURL(new RegExp(`/projects/${alphaId}$`))
  await expect(composer).toHaveText("alpha-only draft")
})

test("Home lists every project's sessions and tells same-named projects apart", async ({ page }) => {
  if (!boot) throw new Error("boot failed")
  await page.goto(boot.baseUrl)
  await page.getByRole("navigation", { name: "Workspace" }).getByRole("button", { name: "Home" }).click()
  await expect(page.locator("[data-session-row]")).toHaveCount(SESSIONS.length)
  await expect(page.locator("[data-session-row]").filter({ hasText: ALPHA_TITLE })).toContainText("kanna-app · alpha")
  await expect(page.locator("[data-session-row]").filter({ hasText: BETA_TITLE })).toContainText("kanna-app · beta")
})

test("Home keeps the greeting, the composer and the session filters in view while the sessions scroll", async ({ page }) => {
  if (!boot) throw new Error("boot failed")
  await page.setViewportSize({ width: 1100, height: 700 })
  await page.goto(boot.baseUrl)
  await page.getByRole("navigation", { name: "Workspace" }).getByRole("button", { name: "Home" }).click()
  const rows = page.locator("[data-session-row]")
  await expect(rows).toHaveCount(SESSIONS.length)
  await rows.last().scrollIntoViewIfNeeded()
  await expect(rows.last()).toBeInViewport({ ratio: 1 })
  await expect(page.getByRole("heading", { level: 1 })).toBeInViewport({ ratio: 1 })
  await expect(page.getByRole("textbox", { name: "What should the session do?" })).toBeInViewport({ ratio: 1 })
  await expect(page.getByRole("group", { name: "Filter sessions" })).toBeInViewport({ ratio: 1 })
  const pinned = await page.locator("[data-pinned]").boundingBox()
  const firstRow = await rows.first().boundingBox()
  const lastRow = await rows.last().boundingBox()
  if (!pinned || !firstRow || !lastRow) throw new Error("Home layout is missing")
  expect(firstRow.y).toBeLessThan(pinned.y + pinned.height)
  expect(lastRow.y).toBeGreaterThanOrEqual(pinned.y + pinned.height)
})

test("Shift+Tab on Home keeps each focused session clear of the pinned composer", async ({ page }) => {
  if (!boot) throw new Error("boot failed")
  await page.setViewportSize({ width: 1100, height: 700 })
  await page.goto(boot.baseUrl)
  await page.getByRole("navigation", { name: "Workspace" }).getByRole("button", { name: "Home" }).click()
  const rows = page.locator("[data-session-row]")
  await expect(rows).toHaveCount(SESSIONS.length)
  await rows.last().focus()
  for (let index = SESSIONS.length - 2; index >= 0; index--) {
    await page.keyboard.press("Shift+Tab")
    const row = rows.nth(index)
    await expect(row).toBeFocused()
    const pinned = await page.locator("[data-pinned]").boundingBox()
    const focused = await row.boundingBox()
    if (!pinned || !focused) throw new Error("Home layout is missing")
    expect(focused.y).toBeGreaterThanOrEqual(pinned.y + pinned.height)
  }
})

test("an address that matches no page says so and leads back to Home", async ({ page }) => {
  if (!boot) throw new Error("boot failed")
  await page.goto(`${boot.baseUrl}/nope/nothing`)
  await expect(page.getByRole("heading", { level: 1, name: "There is no page at this address" })).toBeVisible()
  await expect(page.locator("[data-sidebar]")).toBeVisible()
  await page.getByRole("button", { name: "Back to Home" }).click()
  await expect(page).toHaveURL(`${boot.baseUrl}/`)
  await expect(page.getByRole("heading", { level: 1 })).not.toHaveText("There is no page at this address")
})
