import { test, expect } from "@playwright/test"
import { mkdir, writeFile } from "node:fs/promises"
import { join } from "node:path"
import { bootKanna, type KannaBoot } from "#e2e/boot.ts"
import { fixtureAgentPrompts } from "#e2e/fixture-agent/index.ts"
import { fixtureSessions, seedWorkspace } from "#e2e/workspace-fixture.ts"
import { wsCommand } from "#e2e/ws-command.ts"

let boot: KannaBoot | undefined
let chatId = ""
let longChatId = ""
const LONG_SESSION = "5e5510aa-0000-4000-8000-00000000b001"

async function seedLongSession(home: string) {
  const cwd = join(home, "work/alpha/kanna-app")
  const dir = join(home, ".claude", "projects", cwd.replace(/[^a-zA-Z0-9]/g, "-"))
  await mkdir(dir, { recursive: true })
  const start = Date.now() - 2 * 60 * 60_000
  const at = (offset: number) => new Date(start + offset * 1_000).toISOString()
  const base = { sessionId: LONG_SESSION, cwd, version: "2.1.0" }
  const records: object[] = [
    { ...base, type: "user", uuid: "hist-u0", timestamp: at(0), message: { role: "user", content: "Draw the rail as a flow" } },
    { ...base, type: "assistant", uuid: "hist-a0", timestamp: at(1), message: { id: "hist-m0", role: "assistant", model: "claude-opus-5-5", content: [{ type: "text", text: "The oldest flow:\n\n```mermaid\nflowchart LR\n  Pinned --> Recent\n```" }] } },
  ]
  for (let index = 0; index < 150; index += 1) {
    records.push({ ...base, type: "user", uuid: `hist-fu${index}`, timestamp: at(2 + index * 2), message: { role: "user", content: `Later question ${index + 1}` } })
    records.push({ ...base, type: "assistant", uuid: `hist-fa${index}`, timestamp: at(3 + index * 2), message: { id: `hist-fm${index}`, role: "assistant", model: "claude-opus-5-5", content: [{ type: "text", text: `Later answer ${index + 1}` }] } })
  }
  await writeFile(join(dir, `${LONG_SESSION}.jsonl`), records.map((record) => JSON.stringify(record)).join("\n") + "\n")
}

test.beforeAll(async ({ browser }) => {
  boot = await bootKanna({ agent: "fixture", seed: async (home) => {
    await seedWorkspace(home, 0)
    await seedLongSession(home)
  } })
  const page = await browser.newPage()
  await page.goto(boot.baseUrl)
  await page.waitForSelector("[data-sidebar]", { state: "attached" })
  const [session] = fixtureSessions(0)
  const imported = JSON.parse(await wsCommand(page, "import", { type: "sessions.importClaudeSession", sessionIds: [session?.id, LONG_SESSION] }))
  chatId = imported.result?.results?.[0]?.chatId ?? ""
  longChatId = imported.result?.results?.[1]?.chatId ?? ""
  await page.close()
  if (!chatId || !longChatId) throw new Error(`import failed: ${JSON.stringify(imported)}`)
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
  const input = page.getByRole("textbox", { name: "Session input" })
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

test("output in history older than the loaded transcript is not listed until that history is loaded, then it is listed and reachable", async ({ page }) => {
  if (!boot) throw new Error("boot failed")
  await page.setViewportSize({ width: 1440, height: 900 })
  await page.goto(`${boot.baseUrl}/chat/${longChatId}`)
  const input = page.getByRole("textbox", { name: "Session input" })
  await expect(page.getByText("Later answer 150", { exact: true })).toBeVisible()
  await input.click()
  await page.keyboard.press("ControlOrMeta+b")
  const inspector = page.getByRole("region", { name: "Inspector" })
  await inspector.getByRole("tab", { name: "Artifacts" }).click()
  await expect(inspector.getByText("No rendered output in the loaded transcript yet.")).toBeVisible()

  const diagram = inspector.locator("[data-artifact-id]").filter({ hasText: "Diagram (mermaid)" })
  await expect.poll(async () => {
    await page.evaluate(() => {
      let scroller = document.querySelector("[data-transcript-row-id]")?.parentElement ?? null
      while (scroller && !/(auto|scroll)/.test(getComputedStyle(scroller).overflowY)) scroller = scroller.parentElement
      if (scroller) scroller.scrollTop = 0
    })
    return await diagram.count()
  }, { timeout: 30_000 }).toBe(1)
  await expect(inspector.getByText("No rendered output in the loaded transcript yet.")).toHaveCount(0)
  await input.click()
  await page.keyboard.press("End")
  await diagram.getByRole("button", { name: "Jump to source" }).click()
  await expect.poll(() => page.evaluate(focusedJumpTarget)).toEqual({ message: true, text: expect.stringContaining("The oldest flow") })
})
