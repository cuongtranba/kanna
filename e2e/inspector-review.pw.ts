import { mkdir, writeFile } from "node:fs/promises"
import { join } from "node:path"
import { test, expect, type Page } from "@playwright/test"
import { bootKanna, type KannaBoot } from "#e2e/boot.ts"
import { seedWorkspace } from "#e2e/workspace-fixture.ts"
import { wsCommand } from "#e2e/ws-command.ts"
import { ARTIFACT_SESSION, MOCKUP_SESSION, seedArtifactSession, seedMockupSession } from "#e2e/artifact-session-fixture.ts"

let boot: KannaBoot | undefined
let chatId = ""
let mockupChatId = ""

test.beforeAll(async ({ browser }) => {
  boot = await bootKanna({ seed: async (home) => {
    await seedWorkspace(home, 0)
    await seedArtifactSession(home)
    await seedMockupSession(home)
    const source = join(home, "work/alpha/kanna-app/src")
    await mkdir(source, { recursive: true })
    await writeFile(join(source, "rail.ts"), "export const RAIL = []\n")
  } })
  const page = await browser.newPage()
  await page.goto(boot.baseUrl)
  await page.waitForSelector("[data-sidebar]", { state: "attached" })
  const imported = JSON.parse(await wsCommand(page, "import", { type: "sessions.importClaudeSession", sessionIds: [ARTIFACT_SESSION] }))
  chatId = imported.result?.results?.[0]?.chatId ?? ""
  if (chatId === "") throw new Error(`import failed: ${JSON.stringify(imported)}`)
  const mockup = JSON.parse(await wsCommand(page, "import-mockup", { type: "sessions.importClaudeSession", sessionIds: [MOCKUP_SESSION] }))
  mockupChatId = mockup.result?.results?.[0]?.chatId ?? ""
  await page.close()
  if (mockupChatId === "") throw new Error(`mockup import failed: ${JSON.stringify(mockup)}`)
})

test.afterAll(async () => {
  await boot?.stop()
})

async function openSession(page: Page, session = chatId) {
  if (!boot) throw new Error("boot failed")
  await page.setViewportSize({ width: 1440, height: 900 })
  await page.goto(`${boot.baseUrl}/chat/${session}`)
  await page.locator("[contenteditable='true']").first().waitFor()
}

async function openToolGroup(page: Page) {
  const group = page.getByRole("button", { name: /^Read 1 file, .*ran 1 command$/ })
  await expect(async () => {
    await page.locator("[data-transcript-scroller]").evaluate((scroller) => scroller.scrollTo({ top: 0 }))
    await expect(group).toBeVisible({ timeout: 1_000 })
  }).toPass()
  await group.click()
}

test("a tool group reads as one sentence, and a file name in it opens that file for review beside the transcript without opening the row", async ({ page }) => {
  await openSession(page)
  await openToolGroup(page)
  const row = page.getByRole("button", { name: "Read src/rail.ts", exact: true })
  await page.getByRole("button", { name: "Review rail.ts", exact: true }).click()
  const inspector = page.getByRole("region", { name: "Inspector" })
  await expect(inspector.getByRole("heading", { name: "rail.ts" })).toBeVisible()
  await expect(inspector.getByRole("region", { name: "File preview" })).toContainText("export const RAIL = []")
  await expect(inspector.getByRole("tablist")).toBeHidden()
  await expect(row).toHaveAttribute("aria-expanded", "false")
  await inspector.getByRole("button", { name: "Back to Overview" }).click()
  await expect(inspector.getByRole("tab", { name: "Overview" })).toHaveAttribute("aria-selected", "true")
})

test("a file that is gone from disk says so in the review instead of showing an empty preview", async ({ page }) => {
  await openSession(page)
  await openToolGroup(page)
  await page.getByRole("button", { name: "Review rail-layout.ts", exact: true }).click()
  const inspector = page.getByRole("region", { name: "Inspector" })
  await expect(inspector.getByRole("status").filter({ hasText: "This file is no longer on disk." })).toBeVisible()
})

test("the Inspector opens on Overview, whose headings lead to the full sections", async ({ page }) => {
  await openSession(page)
  await page.locator("[contenteditable='true']").first().click()
  await page.keyboard.press("ControlOrMeta+b")
  const inspector = page.getByRole("region", { name: "Inspector" })
  await expect(inspector.getByRole("tab", { name: "Overview" })).toHaveAttribute("aria-selected", "true")
  await expect(inspector.getByRole("heading", { level: 3 })).toHaveText(["Session", "Connectors", "Changes", "Artifacts"])
  await expect(inspector.getByRole("list", { name: "Latest rendered output" }).getByRole("listitem")).toHaveCount(4)
  await inspector.getByRole("button", { name: "Open Artifacts" }).click()
  await expect(inspector.getByRole("tab", { name: "Artifacts" })).toHaveAttribute("aria-selected", "true")
})

test("an HTML file the agent wrote is reviewed as the rendered page, with its scripts running cut off from Kanna, and switches to its source", async ({ page }) => {
  await openSession(page, mockupChatId)
  await page.getByRole("button", { name: "Wrote 1 file", exact: true }).click()
  await page.getByRole("button", { name: "Review index.html", exact: true }).click()
  const inspector = page.getByRole("region", { name: "Inspector" })
  const preview = inspector.getByRole("region", { name: "File preview" })
  const rendered = preview.frameLocator("iframe")
  await expect(inspector.getByRole("button", { name: "Preview", exact: true })).toHaveAttribute("aria-pressed", "true")
  await expect(rendered.getByRole("heading", { name: "The chat header, cleaned up" })).toBeVisible()
  await expect(rendered.locator("#ran")).toHaveText("scripts on")
  await expect(rendered.locator("#reach")).toHaveText("cut off from Kanna")

  await inspector.getByRole("button", { name: "Source", exact: true }).click()
  await expect(preview.locator("iframe")).toHaveCount(0)
  await expect(preview).toContainText("<h1>The chat header, cleaned up</h1>")

  await inspector.getByRole("button", { name: "Preview", exact: true }).click()
  await expect(rendered.locator("#ran")).toHaveText("scripts on")
})
