import { mkdir, writeFile } from "node:fs/promises"
import { join } from "node:path"
import { test, expect } from "@playwright/test"
import { bootKanna, type KannaBoot } from "#e2e/boot.ts"
import { fixtureAgentPrompts } from "#e2e/fixture-agent/index.ts"
import { fixtureSessions, seedWorkspace } from "#e2e/workspace-fixture.ts"
import { wsCommand } from "#e2e/ws-command.ts"

let boot: KannaBoot | undefined
let chatId = ""

test.beforeAll(async ({ browser }) => {
  boot = await bootKanna({
    agent: "fixture",
    seed: async (home) => {
      await seedWorkspace(home, 0)
      await mkdir(join(home, "work/alpha/kanna-app/src/rail"), { recursive: true })
      await writeFile(join(home, "work/alpha/kanna-app/src/rail/rail-width.ts"), "export const RAIL_WIDTH = 240\n")
    },
  })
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

test("an @ mention picked from the project's files is sent to the agent as that file's path", async ({ page }) => {
  if (!boot) throw new Error("boot failed")
  await page.setViewportSize({ width: 1280, height: 800 })
  await page.goto(`${boot.baseUrl}/chat/${chatId}`)
  const input = page.getByRole("textbox", { name: "Session input" })
  await input.click()
  await page.keyboard.type("Check @rail-wid")
  const option = page.getByRole("listbox", { name: "Mentions" }).getByRole("option", { name: "src/rail/rail-width.ts" })
  await expect(option).toBeVisible()
  await expect(page.getByRole("listbox")).toHaveCount(1)
  await option.click()
  await expect(page.getByRole("listbox")).toHaveCount(0)
  await page.keyboard.type(" before resizing")
  await page.keyboard.press("Enter")

  await expect.poll(async () => (await fixtureAgentPrompts(boot?.kannaHome ?? "")).length).toBe(1)
  const [prompt] = await fixtureAgentPrompts(boot.kannaHome)
  expect(prompt).toContain("src/rail/rail-width.ts")
  expect(prompt).not.toContain("@rail-wid ")
  expect(prompt).toContain("before resizing")
})
