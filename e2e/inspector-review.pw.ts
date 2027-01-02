import { mkdir, writeFile } from "node:fs/promises"
import { join } from "node:path"
import { test, expect, type Locator, type Page } from "@playwright/test"
import { bootKanna, type KannaBoot } from "#e2e/boot.ts"
import { seedWorkspace } from "#e2e/workspace-fixture.ts"
import { wsCommand } from "#e2e/ws-command.ts"
import { ARTIFACT_SESSION, EDIT_SESSION, MOCKUP_SESSION, WIDE_SESSION, seedArtifactSession, seedEditSession, seedMockupSession, seedWideSession } from "#e2e/artifact-session-fixture.ts"

let boot: KannaBoot | undefined
let chatId = ""
let mockupChatId = ""
let editChatId = ""
let wideChatId = ""

test.beforeAll(async ({ browser }) => {
  boot = await bootKanna({ seed: async (home) => {
    await seedWorkspace(home, 0)
    await seedArtifactSession(home)
    await seedMockupSession(home)
    await seedEditSession(home)
    await seedWideSession(home)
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
  const edited = JSON.parse(await wsCommand(page, "import-edit", { type: "sessions.importClaudeSession", sessionIds: [EDIT_SESSION] }))
  editChatId = edited.result?.results?.[0]?.chatId ?? ""
  const wide = JSON.parse(await wsCommand(page, "import-wide", { type: "sessions.importClaudeSession", sessionIds: [WIDE_SESSION] }))
  wideChatId = wide.result?.results?.[0]?.chatId ?? ""
  await page.close()
  if (wideChatId === "") throw new Error(`wide import failed: ${JSON.stringify(wide)}`)
  if (editChatId === "") throw new Error(`edit import failed: ${JSON.stringify(edited)}`)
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

test("an edited file opens whole with the edit marked and in view, steps between its edits, and shows one edit alone", async ({ page }) => {
  await openSession(page, editChatId)
  await page.getByRole("button", { name: /^Edited 2 files/ }).click()
  await page.getByRole("button", { name: "Review convert.ts", exact: true }).last().click()
  const inspector = page.getByRole("region", { name: "Inspector" })
  const preview = inspector.getByRole("region", { name: "File preview" })
  await expect(inspector.getByRole("button", { name: "Full file" })).toHaveAttribute("aria-pressed", "true")
  await expect(inspector.locator("[data-edit-position]")).toHaveText("Edit 2 of 2")
  await expect(inspector.locator("[data-edit-counts]")).toHaveText("+3 −0")
  await expect(preview).toContainText("export const STEP_1 = 1")
  const added = preview.locator('[data-edit-line="added"]')
  await expect(added).toHaveCount(3)
  await expect(added.first()).toBeInViewport()
  await expect(added.first()).toContainText("if (source === null) {")

  await inspector.getByRole("button", { name: "Earlier edit of this file" }).click()
  await expect(inspector.locator("[data-edit-position]")).toHaveText("Edit 1 of 2")
  await expect(inspector.locator("[data-edit-counts]")).toHaveText("+0 −3")

  await inspector.getByRole("button", { name: "This edit" }).click()
  await expect(inspector.getByRole("button", { name: "This edit" })).toHaveAttribute("aria-pressed", "true")
  await expect(preview.locator('[data-edit-line="removed"]')).toHaveCount(3)
  await expect(preview).not.toContainText("STEP_1")
})

async function widestOverflow(region: Locator): Promise<number> {
  return await region.evaluate((root) => Math.max(...[root, ...root.querySelectorAll("*")].map((element) => getComputedStyle(element).display === "inline" ? 0 : element.scrollWidth - element.clientWidth)))
}

for (const viewport of [{ width: 1100, height: 800 }, { width: 390, height: 844 }]) {
  test(`at ${viewport.width}px a reviewed file with lines longer than the Inspector wraps them, so nothing is cut off or scrolls sideways`, async ({ page }) => {
    await openSession(page, wideChatId)
    await page.setViewportSize(viewport)
    await page.locator("[contenteditable='true']").first().click()
    await page.keyboard.press("ControlOrMeta+b")
    const inspector = page.getByRole("region", { name: "Inspector" })
    const preview = inspector.getByRole("region", { name: "File preview" })
    await inspector.getByRole("tab", { name: "Artifacts" }).click()
    for (const name of ["wide.ts", "wide.json", "wide.txt", "wide.md"]) {
      await inspector.getByRole("button", { name: `Review wide/${name}`, exact: true }).click()
      await expect(preview).toContainText("/Users/fixture/work/alpha/")
      if (name === "wide.ts") await expect(preview.locator(".shiki")).toBeVisible()
      await expect.poll(() => widestOverflow(preview), { message: `${name} overflows` }).toBeLessThanOrEqual(1)
      await inspector.getByRole("button", { name: "Back to Artifacts" }).click()
    }
    await inspector.getByRole("button", { name: "Close inspector" }).click()
    await page.getByRole("button", { name: /^Wrote 4 files|^Edited 1 file/ }).click()
    await page.getByRole("button", { name: "Review edited.ts", exact: true }).click()
    await expect(preview.locator('[data-edit-line="added"]')).toBeVisible()
    await expect.poll(() => widestOverflow(preview)).toBeLessThanOrEqual(1)
    await inspector.getByRole("button", { name: "This edit" }).click()
    await expect(preview.locator('[data-edit-line="removed"]')).toBeVisible()
    await expect.poll(() => widestOverflow(preview)).toBeLessThanOrEqual(1)
  })
}
