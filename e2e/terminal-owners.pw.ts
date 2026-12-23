import { test, expect, type Page } from "@playwright/test"
import { bootKanna, type KannaBoot } from "#e2e/boot.ts"
import { fixtureSessions, seedWorkspace } from "#e2e/workspace-fixture.ts"
import { wsCommand } from "#e2e/ws-command.ts"

const ALPHA_TITLE = "Review sidebar layout for the session rail"
const BETA_TITLE = "Review sidebar spacing on mobile"
const ALPHA_CHECKOUT = "kanna-app · alpha"
const BETA_CHECKOUT = "kanna-app · beta"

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

async function openSession(page: Page, title: string) {
  if (!boot) throw new Error("boot failed")
  await page.goto(`${boot.baseUrl}/chat/${chatIds.get(title)}`)
  const composer = sessionPane(page, title).locator("[contenteditable='true']").filter({ visible: true }).first()
  await composer.click()
  await expect.poll(() => page.evaluate(() => document.activeElement?.getAttribute("contenteditable"))).toBe("true")
}

function sessionPane(page: Page, title: string) {
  const panes = page.locator("[data-pane-id]")
  const selectedTab = panes.filter({ has: page.locator('[role="tab"][aria-selected="true"]').filter({ hasText: title }) })
  const soleSession = panes
    .filter({ hasNot: page.locator("[data-pane-tab-strip]") })
    .filter({ has: page.getByRole("heading", { level: 2, name: title }) })
  return selectedTab.or(soleSession)
}

async function terminalSection(page: Page, checkout: string) {
  const inspector = page.getByRole("region", { name: "Inspector" })
  if (!(await inspector.isVisible())) {
    const inspectorTab = page.getByRole("tab", { name: /^Inspector/ })
    if (await inspectorTab.count() > 0) await inspectorTab.click()
    else await page.keyboard.press("ControlOrMeta+b")
  }
  await expect(inspector.locator("header")).toContainText(checkout)
  await inspector.getByRole("tab", { name: "Terminal" }).click()
  return inspector
}

async function newTerminal(page: Page, checkout: string): Promise<string> {
  const inspector = await terminalSection(page, checkout)
  const before = await inspector.getByRole("button", { name: /^Show / }).count()
  await inspector.getByRole("button", { name: "New terminal" }).click()
  await expect(page.locator(".kanna-terminal .xterm-rows").filter({ visible: true })).toHaveCount(1)
  await page.getByRole("tab", { name: /^Inspector/ }).click()
  await expect(inspector.getByRole("button", { name: /^Show / })).toHaveCount(before + 1)
  const label = await inspector.getByRole("button", { name: /^Show / }).last().getAttribute("aria-label")
  return label?.replace(/^Show /, "") ?? ""
}

async function showTerminal(page: Page, checkout: string, name: string) {
  const inspector = await terminalSection(page, checkout)
  await inspector.getByRole("button", { name: `Show ${name}` }).click()
  return page.locator(".kanna-terminal").filter({ visible: true })
}

async function run(page: Page, terminal: ReturnType<Page["locator"]>, command: string) {
  await terminal.click()
  await page.keyboard.type(command)
  await page.keyboard.press("Enter")
}

test("two terminals owned by different projects keep their own scrollback, and closing one never sends its keystrokes to the other", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 })
  await openSession(page, ALPHA_TITLE)
  const alphaFirstName = await newTerminal(page, ALPHA_CHECKOUT)
  const alpha = await showTerminal(page, ALPHA_CHECKOUT, alphaFirstName)
  await run(page, alpha, "echo ALPHA_$((40+2))")
  await expect(alpha.locator(".xterm-rows")).toContainText("ALPHA_42")

  await openSession(page, BETA_TITLE)
  await newTerminal(page, BETA_CHECKOUT)
  const alphaName = `${alphaFirstName} · ${ALPHA_CHECKOUT}`
  const betaName = `${alphaFirstName} · ${BETA_CHECKOUT}`
  await expect(page.getByRole("tab", { name: new RegExp(`^${alphaName}`) })).toHaveCount(1)
  await expect(page.getByRole("tab", { name: new RegExp(`^${betaName}`) })).toHaveCount(1)
  const beta = await showTerminal(page, BETA_CHECKOUT, betaName)
  await run(page, beta, "echo BETA_$((40+2))")
  await expect(beta.locator(".xterm-rows")).toContainText("BETA_42")
  await expect(beta.locator(".xterm-rows")).not.toContainText("ALPHA_42")

  await openSession(page, ALPHA_TITLE)
  const alphaAgain = await showTerminal(page, ALPHA_CHECKOUT, alphaName)
  await expect(alphaAgain.locator(".xterm-rows")).toContainText("ALPHA_42")
  await expect(alphaAgain.locator(".xterm-rows")).not.toContainText("BETA_42")

  const terminalTabs = page.locator('[role="tab"]').filter({ hasText: /^Terminal / })
  await expect(terminalTabs).toHaveCount(2)
  await alphaAgain.click()
  await page.locator('[role="tab"][aria-selected="true"]').filter({ hasText: alphaName }).press("Delete")
  await expect(terminalTabs).toHaveCount(1)
  await expect.poll(() => page.evaluate(() => document.activeElement?.closest(".kanna-terminal") === null)).toBe(true)
  await page.keyboard.type("echo LEAK_$((1+1))")

  await openSession(page, BETA_TITLE)
  const betaAgain = await showTerminal(page, BETA_CHECKOUT, alphaFirstName)
  await expect(betaAgain.locator(".xterm-rows")).toContainText("BETA_42")
  await expect(betaAgain.locator(".xterm-rows")).not.toContainText("LEAK")
})
