import { test, expect, type Page } from "@playwright/test"
import { bootKanna, type KannaBoot } from "#e2e/boot.ts"
import { fixtureSessions, seedWorkspace } from "#e2e/workspace-fixture.ts"
import { wsCommand } from "#e2e/ws-command.ts"
import { ARTIFACT_SESSION, ARTIFACT_TITLE, seedArtifactSession } from "#e2e/artifact-session-fixture.ts"

const PALETTE = "Refine the command palette shortcuts"
const SOURCE = "The rail as a flow"
const DRAFT = "Draft that must survive the jump"

let boot: KannaBoot | undefined
const chatIds = new Map<string, string>()

test.beforeAll(async ({ browser }) => {
  boot = await bootKanna({ seed: async (home) => {
    await seedWorkspace(home, 0)
    await seedArtifactSession(home)
  } })
  const page = await browser.newPage()
  await page.goto(boot.baseUrl)
  await page.waitForSelector("[data-sidebar]", { state: "attached" })
  const sessions = [...fixtureSessions(0).map((session) => ({ id: session.id, title: session.title })), { id: ARTIFACT_SESSION, title: ARTIFACT_TITLE }]
  const imported = JSON.parse(await wsCommand(page, "import", { type: "sessions.importClaudeSession", sessionIds: sessions.map((session) => session.id) }))
  const results: Array<{ chatId?: string }> = imported.result?.results ?? []
  sessions.forEach((session, index) => {
    const chatId = results[index]?.chatId
    if (chatId) chatIds.set(session.title, chatId)
  })
  await page.close()
  if (!chatIds.get(ARTIFACT_TITLE) || !chatIds.get(PALETTE)) throw new Error("import failed")
})

test.afterAll(async () => {
  await boot?.stop()
})

function panes(page: Page) {
  return page.locator("[data-pane-id]")
}

function paneShowing(page: Page, title: string) {
  return panes(page).filter({ has: page.locator('[role="tab"][aria-selected="true"]').filter({ hasText: title }) })
}

function sessionTabs(page: Page, title: string) {
  return page.locator("[role=tab][data-tab-id]").filter({ hasText: title })
}

async function openRail(page: Page, title: string) {
  await page.getByRole("region", { name: "Recent sessions" }).getByRole("button", { name: new RegExp(`^${title}`) }).click()
  await expect(page.getByRole("tab", { name: new RegExp(title) })).toHaveAttribute("aria-selected", "true")
}

async function sideBySide(page: Page, left: string, right: string) {
  if (!boot) throw new Error("boot failed")
  await page.setViewportSize({ width: 1440, height: 900 })
  await page.goto(`${boot.baseUrl}/chat/${chatIds.get(left)}`)
  await expect(panes(page)).toHaveCount(1)
  await expect(page.locator("[data-pane-tab-strip]")).toHaveCount(0)
  await expect(panes(page).getByRole("heading", { level: 2, name: left })).toBeVisible()
  await openRail(page, right)
  await page.getByRole("button", { name: "Split right" }).click()
  await expect(panes(page)).toHaveCount(2)
  await expect(paneShowing(page, left)).toHaveCount(1)
  await expect(paneShowing(page, right)).toHaveCount(1)
}

async function draftIn(page: Page, title: string) {
  const composer = paneShowing(page, title).getByRole("textbox", { name: "Session input" })
  await composer.click()
  await page.keyboard.insertText(DRAFT)
  await expect(composer).toHaveText(DRAFT)
}

async function inspectorFor(page: Page, title: string) {
  await paneShowing(page, title).getByRole("textbox", { name: "Session input" }).click()
  await page.keyboard.press("ControlOrMeta+b")
  const inspector = page.getByRole("region", { name: "Inspector" })
  await expect(inspector.locator("header")).toContainText(title)
  await inspector.getByRole("tab", { name: "Artifacts" }).click()
  return inspector.locator("[data-artifact-id]").filter({ hasText: "Diagram (mermaid)" }).getByRole("button", { name: "Jump to source" })
}

function jumpLanding() {
  const active = document.activeElement
  return {
    pane: active?.closest("[data-pane-id]")?.getAttribute("data-pane-id") ?? null,
    revealed: [...document.querySelectorAll("[data-jump-target]")].map((node) => node.closest("[data-pane-id]")?.getAttribute("data-pane-id") ?? null),
    text: active?.hasAttribute("data-message-id") ? active.textContent ?? "" : "",
  }
}

test("a session already open in one pane is brought forward there when opened again, so it never shows in two panes", async ({ page }) => {
  await sideBySide(page, ARTIFACT_TITLE, PALETTE)
  const artifactPane = await paneShowing(page, ARTIFACT_TITLE).getAttribute("data-pane-id")
  await paneShowing(page, PALETTE).getByRole("textbox", { name: "Session input" }).click()
  await page.getByRole("region", { name: "Recent sessions" }).getByRole("button", { name: new RegExp(`^${ARTIFACT_TITLE}`) }).click()
  await expect(sessionTabs(page, ARTIFACT_TITLE)).toHaveCount(1)
  await expect(panes(page)).toHaveCount(2)
  await expect(paneShowing(page, ARTIFACT_TITLE)).toHaveAttribute("data-pane-id", artifactPane ?? "")
  await page.reload()
  await expect(sessionTabs(page, ARTIFACT_TITLE)).toHaveCount(1)
})

for (const order of [[ARTIFACT_TITLE, PALETTE], [PALETTE, ARTIFACT_TITLE]] as const) {
  test(`with ${order[0] === ARTIFACT_TITLE ? "the session left" : "the session right"} of another, Jump to source lands in the session's own pane, and the other pane keeps its draft and is neither scrolled nor focused`, async ({ page }) => {
    await sideBySide(page, order[0], order[1])
    await draftIn(page, PALETTE)
    const artifactPane = await paneShowing(page, ARTIFACT_TITLE).getAttribute("data-pane-id")
    const jump = await inspectorFor(page, ARTIFACT_TITLE)
    await jump.focus()
    await page.keyboard.press("Enter")
    await expect.poll(() => page.evaluate(jumpLanding)).toEqual({ pane: artifactPane, revealed: [artifactPane], text: expect.stringContaining(SOURCE) })
    await expect(paneShowing(page, PALETTE).getByRole("textbox", { name: "Session input" })).toHaveText(DRAFT)
    await expect(jump).toBeEnabled()
  })
}

test("with the panes folded into one strip, Jump to source brings the session's tab forward and keeps the other session's draft", async ({ page }) => {
  await sideBySide(page, ARTIFACT_TITLE, PALETTE)
  await draftIn(page, PALETTE)
  const artifactPane = await paneShowing(page, ARTIFACT_TITLE).getAttribute("data-pane-id")
  const jump = await inspectorFor(page, ARTIFACT_TITLE)
  await page.setViewportSize({ width: 900, height: 900 })
  await expect(panes(page)).toHaveCount(1)
  await expect(page.getByRole("tab", { name: "Inspector", exact: true })).toHaveAttribute("aria-selected", "true")
  await jump.focus()
  await page.keyboard.press("Enter")
  await expect(page.getByRole("tab", { name: new RegExp(ARTIFACT_TITLE) })).toHaveAttribute("aria-selected", "true")
  await expect.poll(() => page.evaluate(jumpLanding)).toEqual({ pane: expect.any(String), revealed: [expect.any(String)], text: expect.stringContaining(SOURCE) })
  await page.getByRole("tab", { name: new RegExp(PALETTE) }).click()
  await expect(paneShowing(page, PALETTE).getByRole("textbox", { name: "Session input" })).toHaveText(DRAFT)
  await page.setViewportSize({ width: 1440, height: 900 })
  await expect(paneShowing(page, ARTIFACT_TITLE)).toHaveAttribute("data-pane-id", artifactPane ?? "")
})

test("a jump asked for while the window shrinks and folds the panes still lands in the session's pane", async ({ page }) => {
  await sideBySide(page, ARTIFACT_TITLE, PALETTE)
  await draftIn(page, PALETTE)
  const jump = await inspectorFor(page, ARTIFACT_TITLE)
  await jump.focus()
  await Promise.all([page.keyboard.press("Enter"), page.setViewportSize({ width: 900, height: 900 })])
  await expect(panes(page)).toHaveCount(1)
  await expect.poll(() => page.evaluate(jumpLanding)).toEqual({ pane: expect.any(String), revealed: [expect.any(String)], text: expect.stringContaining(SOURCE) })
  await expect(page.locator("[aria-busy=true]")).toHaveCount(0)
  await page.getByRole("tab", { name: new RegExp(PALETTE) }).click()
  await expect(paneShowing(page, PALETTE).getByRole("textbox", { name: "Session input" })).toHaveText(DRAFT)
})

test("closing the session before its jump lands cancels the jump: nothing else is scrolled or focused, and reopening the session never replays it", async ({ page }) => {
  await sideBySide(page, ARTIFACT_TITLE, PALETTE)
  await draftIn(page, PALETTE)
  await inspectorFor(page, ARTIFACT_TITLE)
  await page.setViewportSize({ width: 900, height: 900 })
  await expect(panes(page)).toHaveCount(1)
  await expect(page.getByRole("tab", { name: "Inspector", exact: true })).toHaveAttribute("aria-selected", "true")
  const closedBeforeLanding = await page.evaluate((title) => {
    const button = [...document.querySelectorAll("[data-artifact-id]")].find((node) => node.textContent?.includes("Diagram (mermaid)"))?.querySelector("button")
    const tab = [...document.querySelectorAll("[role=tab][data-tab-id]")].find((node) => node.textContent?.includes(title))
    if (!(button instanceof HTMLButtonElement) || !(tab instanceof HTMLElement)) return "missing controls"
    button.click()
    const landed = document.querySelector("[data-jump-target]") !== null
    tab.dispatchEvent(new KeyboardEvent("keydown", { key: "Delete", bubbles: true, cancelable: true }))
    return landed ? "landed before close" : "closed"
  }, ARTIFACT_TITLE)
  expect(closedBeforeLanding).toBe("closed")
  await expect(sessionTabs(page, ARTIFACT_TITLE)).toHaveCount(0)
  await expect(page.locator("[data-jump-target]")).toHaveCount(0)
  await expect(page.locator("[aria-busy=true]")).toHaveCount(0)
  await page.getByRole("tab", { name: new RegExp(PALETTE) }).click()
  await expect(paneShowing(page, PALETTE).getByRole("textbox", { name: "Session input" })).toHaveText(DRAFT)
  await expect(page.locator("[data-message-id][data-jump-target]")).toHaveCount(0)

  await openRail(page, ARTIFACT_TITLE)
  const reopened = paneShowing(page, ARTIFACT_TITLE)
  await expect(reopened.getByText("Answer 60: keep the gap")).toBeInViewport()
  await expect(reopened.getByText(SOURCE)).not.toBeInViewport()
  await expect(page.locator("[data-jump-target]")).toHaveCount(0)
})
