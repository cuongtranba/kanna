import { readFile } from "node:fs/promises"
import { join } from "node:path"
import { test, expect, type Page } from "@playwright/test"
import { bootKanna, type KannaBoot } from "#e2e/boot.ts"
import { fixtureSessions, seedWorkspace } from "#e2e/workspace-fixture.ts"
import { wsCommand } from "#e2e/ws-command.ts"

const SESSIONS = fixtureSessions(0)
const ALPHA_TITLE = "Review sidebar layout for the session rail"
const BETA_TITLE = "Review sidebar spacing on mobile"
const STACK_TITLE = "Fixture platform stack"

let boot: KannaBoot | undefined
const chatIdByTitle = new Map<string, string>()

test.describe.configure({ mode: "serial" })

function started(): KannaBoot {
  if (!boot) throw new Error("boot failed")
  return boot
}

async function projectIdFor(page: Page, home: string, relative: string): Promise<string> {
  const opened = JSON.parse(await wsCommand(page, `open-${relative}`, { type: "project.open", localPath: join(home, relative) }))
  const projectId: string = opened.result?.projectId ?? ""
  if (!projectId) throw new Error(`project.open failed: ${JSON.stringify(opened)}`)
  return projectId
}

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
  const alpha = await projectIdFor(page, boot.kannaHome, "work/alpha/kanna-app")
  const beta = await projectIdFor(page, boot.kannaHome, "work/beta/kanna-app")
  const created = JSON.parse(await wsCommand(page, "stack", { type: "stack.create", title: STACK_TITLE, projectIds: [alpha, beta] }))
  await page.close()
  if (!created.result?.stackId) throw new Error(`stack.create failed: ${JSON.stringify(created)}`)
  if (!chatIdByTitle.has(ALPHA_TITLE)) throw new Error(`import failed: ${JSON.stringify(imported)}`)
})

test.afterAll(async () => {
  await boot?.stop()
})

function chatUrl(title: string): string {
  return `${started().baseUrl}/chat/${chatIdByTitle.get(title)}`
}

async function openChatWithNothingFocused(page: Page): Promise<void> {
  await page.setViewportSize({ width: 1440, height: 900 })
  await page.goto(chatUrl(ALPHA_TITLE))
  await page.locator("[contenteditable='true']").first().waitFor()
  await releaseFocus(page)
}

async function releaseFocus(page: Page): Promise<void> {
  await page.evaluate(() => {
    const active = document.activeElement
    if (active instanceof HTMLElement) active.blur()
  })
}

async function expectAtStacks(page: Page): Promise<void> {
  await expect(page).toHaveURL(`${started().baseUrl}/projects`)
  const heading = page.getByRole("heading", { name: "Stacks", level: 2 })
  await expect(heading).toBeFocused()
  await expect(heading).toBeInViewport()
  await expect(page.locator("[data-directory-result]").filter({ hasText: STACK_TITLE })).toBeVisible()
}

async function recordDefaultPrevented(page: Page): Promise<void> {
  await page.evaluate(() => {
    const seen: string[] = []
    Reflect.set(window, "__keysSeen", seen)
    window.addEventListener("keydown", (event) => { seen.push(`${event.key}:${event.defaultPrevented}`) })
  })
}

function keysSeen(page: Page): Promise<string[]> {
  return page.evaluate(() => {
    const seen = Reflect.get(window, "__keysSeen")
    return Array.isArray(seen) ? seen.map(String) : []
  })
}

test("pressing g then s with the default shortcut lands on the Stacks section of the Projects directory, focused and in view", async ({ page }) => {
  await openChatWithNothingFocused(page)
  await page.keyboard.press("g")
  await page.keyboard.press("s")
  await expectAtStacks(page)
})

test("g and s typed into the composer stay text and never navigate, and the draft survives a jump to Stacks and back", async ({ page }) => {
  await openChatWithNothingFocused(page)
  const editor = page.locator("[contenteditable='true']").first()
  await editor.click()
  await page.keyboard.type("keep this g s draft")
  await expect(editor).toContainText("keep this g s draft")
  await expect(page).toHaveURL(chatUrl(ALPHA_TITLE))
  await releaseFocus(page)
  await page.keyboard.press("g")
  await page.keyboard.press("s")
  await expectAtStacks(page)
  await page.goBack()
  await expect(page).toHaveURL(chatUrl(ALPHA_TITLE))
  await expect(page.locator("[contenteditable='true']").first()).toContainText("keep this g s draft")
})

test("in a split layout the jump opens Stacks in the focused pane, keeps every pane and session tab, and leaves the other pane's session in place", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 })
  await page.goto(chatUrl(ALPHA_TITLE))
  const panes = page.locator("[data-pane-id]")
  await expect(panes).toHaveCount(1)
  await page.getByRole("region", { name: "Recent sessions" }).getByRole("button", { name: new RegExp(`^${BETA_TITLE}`) }).click()
  await page.getByRole("button", { name: "Split right" }).click()
  await expect(panes).toHaveCount(2)
  const paneIds = await panes.evaluateAll((nodes) => nodes.map((node) => node.getAttribute("data-pane-id")))
  const tabsBefore = await page.locator("[role=tab][data-tab-id]").evaluateAll((nodes) => nodes.map((node) => node.getAttribute("data-tab-id")))
  const focusedId = await page.locator("[data-pane-focused='true']").getAttribute("data-pane-id")
  const otherPane = page.locator(`[data-pane-id]:not([data-pane-id="${focusedId}"])`)
  const otherSelected = await otherPane.locator('[role="tab"][aria-selected="true"]').innerText()
  await releaseFocus(page)
  await page.keyboard.press("g")
  await page.keyboard.press("s")
  const focusedPane = page.locator(`[data-pane-id="${focusedId}"]`)
  await expect(focusedPane.getByRole("heading", { name: "Stacks", level: 2 })).toBeFocused()
  expect(await panes.evaluateAll((nodes) => nodes.map((node) => node.getAttribute("data-pane-id")))).toEqual(paneIds)
  const tabsAfter = await page.locator("[role=tab][data-tab-id]").evaluateAll((nodes) => nodes.map((node) => node.getAttribute("data-tab-id")))
  expect(tabsAfter).toEqual(expect.arrayContaining(tabsBefore))
  await expect(otherPane.locator('[role="tab"][aria-selected="true"]')).toHaveText(otherSelected)
  await expect(otherPane.getByRole("heading", { name: "Stacks", level: 2 })).toHaveCount(0)
})

test("a lone g or s is left to the page, and g followed by another key does not jump", async ({ page }) => {
  await openChatWithNothingFocused(page)
  await recordDefaultPrevented(page)
  await page.keyboard.press("g")
  await page.keyboard.press("x")
  await page.keyboard.press("s")
  await page.keyboard.press("g")
  await page.keyboard.press("j")
  await page.keyboard.press("s")
  await expect.poll(() => keysSeen(page)).toEqual(["g:false", "x:false", "s:false", "g:false", "j:false", "s:false"])
  await expect(page).toHaveURL(chatUrl(ALPHA_TITLE))
})

test("the directory search filtering the stacks away is cleared by the jump, so the Stacks section is there to land on", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 })
  await page.goto(`${started().baseUrl}/projects`)
  const search = page.getByRole("searchbox", { name: "Search projects, stacks and folders" })
  await search.fill("beta/kanna")
  await search.press("g")
  await search.press("s")
  await expect(search).toHaveValue("beta/kannags")
  await expect(page.getByRole("heading", { name: "Stacks", level: 2 })).toHaveCount(0)
  await releaseFocus(page)
  await page.keyboard.press("g")
  await page.keyboard.press("s")
  await expect(search).toHaveValue("")
  await expectAtStacks(page)
})

test("a custom Jump To Stacks shortcut replaces g s, and restoring the default brings g s back", async ({ page }) => {
  const keybindings = join(started().kannaHome, ".kanna", "keybindings.json")
  await page.setViewportSize({ width: 1440, height: 900 })
  await page.goto(`${started().baseUrl}/settings/keybindings`)
  const row = page.locator("div").filter({ has: page.getByText("Jump To Stacks", { exact: true }) }).filter({ has: page.getByRole("textbox") }).last()
  const field = row.getByRole("textbox")
  await expect(field).toHaveValue("g s")
  await field.fill("g t")
  await field.blur()
  await expect.poll(async () => JSON.parse(await readFile(keybindings, "utf8")).jumpToStacks).toEqual(["g t"])

  await openChatWithNothingFocused(page)
  await page.keyboard.press("g")
  await page.keyboard.press("s")
  await expect(page).toHaveURL(chatUrl(ALPHA_TITLE))
  await page.keyboard.press("g")
  await page.keyboard.press("t")
  await expectAtStacks(page)

  await page.goto(`${started().baseUrl}/settings/keybindings`)
  await row.getByRole("button", { name: "Restore: g s" }).click()
  await expect.poll(async () => JSON.parse(await readFile(keybindings, "utf8")).jumpToStacks).toEqual(["g s"])
  await openChatWithNothingFocused(page)
  await page.keyboard.press("g")
  await page.keyboard.press("s")
  await expectAtStacks(page)
})
