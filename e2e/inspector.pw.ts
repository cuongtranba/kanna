import { test, expect, type Page } from "@playwright/test"
import { bootKanna, type KannaBoot } from "#e2e/boot.ts"
import { fixtureSessions, seedWorkspace } from "#e2e/workspace-fixture.ts"
import { wsCommand } from "#e2e/ws-command.ts"
import { ARTIFACT_SESSION, ARTIFACT_TITLE, seedArtifactSession } from "#e2e/artifact-session-fixture.ts"

const OTHER_TITLE = "Refine the command palette shortcuts"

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
  if (!chatIds.get(ARTIFACT_TITLE)) throw new Error(`import failed: ${JSON.stringify(imported)}`)
})

test.afterAll(async () => {
  await boot?.stop()
})

async function openInspector(page: Page, title: string) {
  if (!boot) throw new Error("boot failed")
  await page.goto(`${boot.baseUrl}/chat/${chatIds.get(title)}`)
  await page.locator("[contenteditable='true']").first().waitFor()
  await page.locator("[contenteditable='true']").first().click()
  await page.keyboard.press("ControlOrMeta+b")
  const inspector = page.getByRole("region", { name: "Inspector" })
  await expect(inspector).toBeVisible()
  return inspector
}

test("the inspector names the session in focus and follows it to another session", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 })
  const inspector = await openInspector(page, ARTIFACT_TITLE)
  await expect(inspector.locator("header")).toContainText(ARTIFACT_TITLE)
  await expect(inspector.locator("header")).toContainText("kanna-app · alpha")
  await expect(inspector.getByRole("tab")).toHaveText(["Overview", "Changes", "Terminal", "Activity", "Artifacts"])
  await page.getByRole("button", { name: new RegExp(`^${OTHER_TITLE}`) }).first().click()
  await expect(inspector.locator("header")).toContainText(OTHER_TITLE)
  await expect(inspector.locator("header")).not.toContainText(ARTIFACT_TITLE)
})

test("choosing a session in the rail while the inspector has focus keeps the inspector open and points it at that session", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 })
  const inspector = await openInspector(page, ARTIFACT_TITLE)
  await inspector.getByRole("tab", { name: "Activity" }).click()
  await page.getByRole("button", { name: new RegExp(`^${OTHER_TITLE}`) }).first().click()
  await expect(page.getByRole("tab", { name: "Inspector", exact: true })).toHaveAttribute("aria-selected", "true")
  await expect(inspector).toBeVisible()
  await expect(inspector.locator("header")).toContainText(OTHER_TITLE)
  await expect(inspector.getByRole("tab", { name: "Activity" })).toHaveAttribute("aria-selected", "true")
  await expect(page).toHaveURL(new RegExp(`/chat/${chatIds.get(OTHER_TITLE)}$`))
  await expect(page.locator('[role="tab"][aria-selected="true"]').filter({ hasText: OTHER_TITLE })).toBeVisible()
})

test("artifacts list the session's diagram and generated view, and Jump to source brings the exact message into view", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 })
  const inspector = await openInspector(page, ARTIFACT_TITLE)
  await inspector.getByRole("tab", { name: "Artifacts" }).click()
  const diagram = inspector.locator("[data-artifact-id]").filter({ hasText: "Diagram (mermaid)" })
  await expect(diagram).toBeVisible()
  await expect(inspector.locator("[data-artifact-id]").filter({ hasText: "Rail sizes" })).toBeVisible()
  const source = page.locator("[data-transcript-row-id]").filter({ hasText: "The rail as a flow" })
  await expect(source).not.toBeInViewport()
  await diagram.getByRole("button", { name: "Jump to source" }).click()
  await expect(source).toBeInViewport()
  await expect.poll(() => page.evaluate(focusedJumpTarget)).toEqual({ message: true, row: false, text: expect.stringContaining("The rail as a flow") })
})

function focusedJumpTarget() {
  const active = document.activeElement
  return {
    message: active?.hasAttribute("data-message-id") === true && active.hasAttribute("data-jump-target"),
    row: active?.hasAttribute("data-transcript-row-id") === true,
    text: active?.textContent ?? "",
  }
}

test("Jump to source on a file written inside a collapsed tool group opens the group and focuses that one tool call", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 })
  const inspector = await openInspector(page, ARTIFACT_TITLE)
  await inspector.getByRole("tab", { name: "Artifacts" }).click()
  const written = inspector.locator("[data-artifact-id]").filter({ hasText: "rail-layout.ts" })
  await expect(written).toBeVisible()
  await written.getByRole("button", { name: "Jump to source" }).click()
  await expect.poll(() => page.evaluate(focusedJumpTarget)).toEqual({ message: true, row: false, text: expect.stringContaining("rail-layout.ts") })
  expect((await page.evaluate(focusedJumpTarget)).text).not.toContain("List sources")
  await expect(written.getByRole("button", { name: "Jump to source" })).toBeEnabled()
})

test("a plain code block is listed as code, and Jump to source focuses the message that holds it", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 })
  const inspector = await openInspector(page, ARTIFACT_TITLE)
  await inspector.getByRole("tab", { name: "Artifacts" }).click()
  const code = inspector.locator("[data-artifact-id]").filter({ hasText: "Code (ts)" })
  await expect(code).toBeVisible()
  await code.getByRole("button", { name: "Jump to source" }).click()
  await expect.poll(() => page.evaluate(focusedJumpTarget)).toEqual({ message: true, row: false, text: expect.stringContaining("RAIL_GAP_PX") })
})

test("a jump requested just before switching sessions is cancelled and never fires when the session is reopened", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 })
  const inspector = await openInspector(page, ARTIFACT_TITLE)
  await inspector.getByRole("tab", { name: "Artifacts" }).click()
  const diagram = inspector.locator("[data-artifact-id]").filter({ hasText: "Diagram (mermaid)" })
  await expect(diagram).toBeVisible()
  const otherRow = page.locator("[data-sidebar]").getByRole("button", { name: new RegExp(`^${OTHER_TITLE}`) }).first()
  await expect(otherRow).toBeVisible()
  await page.evaluate(([jumpLabel, otherTitle]) => {
    const jump = [...document.querySelectorAll("[data-artifact-id] button")].find((node) => node.textContent?.includes(jumpLabel))
    const other = [...document.querySelectorAll("[data-sidebar] button")].find((node) => node.textContent?.startsWith(otherTitle))
    if (!(jump instanceof HTMLElement) || !(other instanceof HTMLElement)) throw new Error("controls missing")
    jump.click()
    other.click()
  }, ["Jump to source", OTHER_TITLE])
  await expect(page.getByRole("region", { name: "Inspector" }).locator("header")).toContainText(OTHER_TITLE)
  await page.locator("[data-sidebar]").getByRole("button", { name: new RegExp(`^${ARTIFACT_TITLE}`) }).first().click()
  await expect(page.getByRole("region", { name: "Inspector" }).locator("header")).toContainText(ARTIFACT_TITLE)
  await page.waitForTimeout(1_000)
  await expect(page.locator("[data-jump-target]")).toHaveCount(0)
  expect(await page.evaluate(() => document.activeElement?.hasAttribute("data-message-id") ?? false)).toBe(false)
  await expect(diagram.getByRole("button", { name: "Jump to source" })).toBeEnabled()
})

test("activity and the overview show only what the session reports, and Close returns focus to the session's composer", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 })
  const inspector = await openInspector(page, ARTIFACT_TITLE)
  await inspector.getByRole("tab", { name: "Activity" }).click()
  await expect(inspector.getByRole("tabpanel")).toContainText("Nothing queued.")
  await expect(inspector.getByRole("tabpanel")).toContainText("No background tasks running.")
  await expect(inspector.getByRole("tabpanel")).toContainText("No subagent runs in this session.")
  await inspector.getByRole("tab", { name: "Activity" }).press("ArrowRight")
  await inspector.getByRole("tab", { name: "Artifacts" }).press("ArrowRight")
  await expect(inspector.getByRole("tab", { name: "Overview" })).toBeFocused()
  await expect(inspector.getByRole("tabpanel")).toContainText("work/alpha/kanna-app")
  await inspector.getByRole("button", { name: "Close inspector" }).click()
  await expect(page.getByRole("region", { name: "Inspector" })).toHaveCount(0)
  await expect.poll(() => page.evaluate(() => document.activeElement?.getAttribute("contenteditable"))).toBe("true")
})

test("the terminal section lists the project's two terminals and shows the one picked", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 })
  const inspector = await openInspector(page, ARTIFACT_TITLE)
  await inspector.getByRole("tab", { name: "Terminal" }).click()
  for (let created = 0; created < 2; created += 1) {
    await page.getByRole("region", { name: "Inspector" }).getByRole("button", { name: "New terminal" }).click()
    await page.getByRole("tab", { name: /^Inspector/ }).click()
  }
  const shows = inspector.getByRole("button", { name: /^Show / })
  await expect(shows).toHaveCount(2)
  const names = await shows.evaluateAll((buttons) => buttons.map((button) => button.getAttribute("aria-label")?.replace(/^Show /, "") ?? ""))
  expect(new Set(names).size).toBe(2)
  for (const name of names) {
    await page.getByRole("region", { name: "Inspector" }).getByRole("button", { name: `Show ${name}` }).click()
    await expect(page.locator('[role="tab"][aria-selected="true"]').filter({ hasText: name })).toBeVisible()
    await page.getByRole("tab", { name: /^Inspector/ }).click()
  }
})

test("on a phone the inspector is one tab named in the header, and Close goes back to the session", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 })
  const inspector = await openInspector(page, ARTIFACT_TITLE)
  await expect(page.locator("[data-active-destination]:visible")).toHaveText("Inspector")
  await expect(inspector.getByRole("tab")).toHaveCount(5)
  await inspector.getByRole("tab", { name: "Artifacts" }).click()
  await expect(inspector.locator("[data-artifact-id]")).toHaveCount(4)
  await inspector.getByRole("button", { name: "Close inspector" }).click()
  await expect(inspector).toHaveCount(0)
  await expect(page).toHaveURL(new RegExp(`/chat/${chatIds.get(ARTIFACT_TITLE)}$`))
  await expect(page.locator("[data-active-destination]:visible")).toHaveText("kanna-app · alpha")
})
