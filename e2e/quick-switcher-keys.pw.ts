import { test, expect, type Page } from "@playwright/test"
import { bootKanna, type KannaBoot } from "#e2e/boot.ts"
import { fixtureSessions, seedWorkspace } from "#e2e/workspace-fixture.ts"
import { wsCommand } from "#e2e/ws-command.ts"

const ALPHA_TITLE = "Review sidebar layout for the session rail"
const ALPHA_CHECKOUT = "kanna-app · alpha"
const PALETTE = "Refine the command palette shortcuts"

let boot: KannaBoot | undefined
const chatIds = new Map<string, string>()

test.beforeAll(async ({ browser }) => {
  boot = await bootKanna({ seed: async (home) => { await seedWorkspace(home, 0) } })
  const page = await browser.newPage()
  await page.goto(boot.baseUrl)
  await page.waitForSelector("[data-sidebar]", { state: "attached" })
  const sessions = fixtureSessions(0)
  const imported = JSON.parse(await wsCommand(page, "import", { type: "sessions.importClaudeSession", sessionIds: sessions.map((session) => session.id) }))
  const results: Array<{ chatId?: string }> = imported.result?.results ?? []
  sessions.forEach((session, index) => {
    const chatId = results[index]?.chatId
    if (chatId) chatIds.set(session.title, chatId)
  })
  await page.close()
})

test.afterAll(async () => {
  await boot?.stop()
})

async function openAlpha(page: Page) {
  if (!boot) throw new Error("boot failed")
  await page.setViewportSize({ width: 1440, height: 900 })
  await page.goto(`${boot.baseUrl}/chat/${chatIds.get(ALPHA_TITLE)}`)
  await expect(page.getByRole("heading", { level: 2, name: ALPHA_TITLE, exact: true })).toBeVisible()
}

async function openTerminal(page: Page) {
  await page.keyboard.press("ControlOrMeta+b")
  const inspector = page.getByRole("region", { name: "Inspector" })
  await expect(inspector.locator("header")).toContainText(ALPHA_CHECKOUT)
  await inspector.getByRole("tab", { name: "Terminal" }).click()
  await inspector.getByRole("button", { name: "New terminal" }).click()
  const terminal = page.locator(".kanna-terminal").filter({ visible: true })
  await expect(terminal.locator(".xterm-rows")).toHaveCount(1)
  await terminal.click()
  await page.keyboard.type("echo READY_$((1+1))")
  await page.keyboard.press("Enter")
  await expect(terminal.locator(".xterm-rows")).toContainText("READY_2")
  return terminal
}

test("the switcher shortcut stays with a focused terminal, keys typed into the switcher never reach the terminal, and Escape returns focus to where the switcher was opened", async ({ page }) => {
  await openAlpha(page)
  const terminal = await openTerminal(page)
  await expect.poll(() => page.evaluate(() => document.activeElement?.closest(".kanna-terminal") !== null)).toBe(true)

  await page.keyboard.press("ControlOrMeta+k")
  const search = page.getByRole("dialog").getByRole("combobox")
  await expect(terminal.locator(".xterm-rows")).toContainText("READY_2")
  await expect(search).toHaveCount(0)
  await expect.poll(() => page.evaluate(() => document.activeElement?.closest(".kanna-terminal") !== null)).toBe(true)

  const trigger = page.getByRole("navigation", { name: "Workspace" }).getByRole("button", { name: /^Search/ })
  await trigger.click()
  await expect(search).toBeFocused()
  await page.keyboard.type("echo SWITCHER_$((2+3))")
  await page.keyboard.press("Control+c")
  await page.keyboard.press("ArrowUp")
  await page.keyboard.press("Backspace")
  await expect(search).toBeFocused()
  await expect(search).toHaveValue("echo SWITCHER_$((2+3)")
  await page.keyboard.press("Escape")
  await expect(search).toHaveCount(0)
  await expect(trigger).toBeFocused()

  await terminal.click()
  await page.keyboard.type("echo AFTER_$((3+4))")
  await page.keyboard.press("Enter")
  const rows = terminal.locator(".xterm-rows")
  await expect(rows).toContainText("AFTER_7")
  await expect(rows).not.toContainText("SWITCHER")
  await expect(rows).not.toContainText("^C")
})

test("Enter that confirms an IME composition in the switcher neither opens a row nor closes the switcher, and the committed text filters the list", async ({ page }) => {
  await openAlpha(page)
  const url = page.url()
  await page.keyboard.press("ControlOrMeta+k")
  const search = page.getByRole("dialog").getByRole("combobox")
  await expect(search).toBeFocused()
  const cdp = await page.context().newCDPSession(page)
  await cdp.send("Input.imeSetComposition", { text: "palette", selectionStart: 7, selectionEnd: 7 })
  await search.evaluate((input) => {
    input.dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", code: "Enter", keyCode: 229, isComposing: true, bubbles: true, cancelable: true }))
  })
  await cdp.send("Input.insertText", { text: "palette" })
  await expect(search).toBeVisible()
  await expect(search).toHaveValue("palette")
  expect(page.url()).toBe(url)
  await expect(page.getByRole("option", { selected: true })).toContainText(PALETTE)

  await page.keyboard.press("Enter")
  await expect(search).toHaveCount(0)
  await expect(page).toHaveURL(new RegExp(`/chat/${chatIds.get(PALETTE)}$`))
})

test("the page shortcuts open Home and Settings from a session, Search lists them with their keys, and a settings section opens by a shortcut the user gives it", async ({ page }) => {
  if (!boot) throw new Error("boot failed")
  const origin = boot.baseUrl
  await openAlpha(page)

  await page.keyboard.press("Control+Alt+h")
  await expect(page).toHaveURL(`${origin}/`)

  await page.keyboard.press("Control+Alt+s")
  await expect(page).toHaveURL(`${origin}/settings/general`)

  await page.goto(`${origin}/settings/keybindings`)
  const field = page.getByRole("textbox", { name: "Open Settings: Models", exact: true })
  await expect(field).toHaveValue("")
  await field.fill("ctrl+alt+m")
  await field.blur()
  await expect(async () => {
    await page.keyboard.press("Control+Alt+m")
    await expect(page).toHaveURL(`${origin}/settings/models`, { timeout: 1000 })
  }).toPass()

  await page.getByRole("navigation", { name: "Workspace" }).getByRole("button", { name: /^Search/ }).click()
  await page.getByRole("dialog").getByRole("combobox").fill("Open Settings: Models")
  await expect(page.getByRole("option", { name: /Open Settings: Models/ })).toContainText("M")
})
