import { test, expect } from "@playwright/test"
import { bootKanna, type KannaBoot } from "./boot"
import { fixtureAgentPrompts } from "./fixture-agent"
import { fixtureSessions, seedWorkspace } from "./workspace-fixture"
import { wsCommand } from "./ws-command"

let boot: KannaBoot | undefined
let chatId = ""

test.beforeAll(async ({ browser }) => {
  boot = await bootKanna({ agent: "fixture", seed: async (home) => { await seedWorkspace(home, 0) } })
  const page = await browser.newPage()
  await page.goto(boot.baseUrl)
  await page.waitForSelector("[data-sidebar]", { state: "attached" })
  const [session] = fixtureSessions(0)
  const imported = JSON.parse(await wsCommand(page, "import", { type: "sessions.importClaudeSession", sessionIds: [session?.id] }))
  chatId = imported.result?.results?.[0]?.chatId ?? ""
  await page.close()
  if (!chatId) throw new Error(`import failed: ${JSON.stringify(imported)}`)
})

test.afterAll(async () => {
  await boot?.stop()
})

function focusedJumpTarget() {
  const active = document.activeElement
  return {
    message: active?.hasAttribute("data-message-id") === true && active.hasAttribute("data-jump-target"),
    text: active?.textContent ?? "",
  }
}

test("a file sent with a prompt is listed in the Inspector as an attachment, and Jump to source focuses that prompt", async ({ page }) => {
  if (!boot) throw new Error("boot failed")
  await page.setViewportSize({ width: 1440, height: 900 })
  await page.goto(`${boot.baseUrl}/chat/${chatId}`)
  const input = page.getByRole("textbox", { name: "Chat input" })
  await input.waitFor()
  const chooser = page.waitForEvent("filechooser")
  await page.getByRole("button", { name: "Add attachment" }).click()
  await (await chooser).setFiles({ name: "rail-notes.txt", mimeType: "text/plain", buffer: Buffer.from("Pinned 4, Recent 12") })
  await expect(page.getByRole("button", { name: /Remove rail-notes\.txt/ })).toBeVisible()
  await input.click()
  await page.keyboard.insertText("Summarise the attached rail notes")
  await page.keyboard.press("Enter")
  await expect.poll(async () => (await fixtureAgentPrompts(boot?.kannaHome ?? "")).join("\n")).toContain("rail-notes.txt")
  await expect(page.getByText(/^Fixture agent reply: /).last()).toBeVisible()

  await input.click()
  await page.keyboard.press("ControlOrMeta+b")
  const inspector = page.getByRole("region", { name: "Inspector" })
  await inspector.getByRole("tab", { name: "Artifacts" }).click()
  const attachment = inspector.locator("[data-artifact-id]").filter({ hasText: "rail-notes.txt" })
  await expect(attachment).toContainText("Attachment")
  await expect(inspector.locator("[data-artifact-id]")).toHaveCount(1)
  await attachment.getByRole("button", { name: "Jump to source" }).click()
  await expect.poll(() => page.evaluate(focusedJumpTarget)).toEqual({ message: true, text: expect.stringContaining("Summarise the attached rail notes") })
  await expect(attachment.getByRole("status")).toHaveCount(0)
})
