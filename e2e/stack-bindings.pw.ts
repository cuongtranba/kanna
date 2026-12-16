import { test, expect } from "@playwright/test"
import { bootKanna, type KannaBoot } from "./boot"
import { fixtureSessions, seedWorkspace } from "./workspace-fixture"
import { wsCommand } from "./ws-command"

const ALPHA = "kanna-app · alpha"
const BETA = "kanna-app · beta"
const STACK = "Same-name stack"

let boot: KannaBoot | undefined

test.beforeAll(async ({ browser }) => {
  boot = await bootKanna({ seed: async (home) => { await seedWorkspace(home, 0) } })
  const page = await browser.newPage()
  await page.goto(boot.baseUrl)
  await page.waitForSelector("[data-sidebar]", { state: "attached" })
  const sessions = fixtureSessions(0)
  const imported = JSON.parse(await wsCommand(page, "import", { type: "sessions.importClaudeSession", sessionIds: sessions.map((session) => session.id) }))
  const results: Array<{ chatId?: string }> = imported.result?.results ?? []
  await page.close()
  if (results.filter((result) => typeof result.chatId === "string").length !== sessions.length) throw new Error("import failed")
})

test.afterAll(async () => {
  await boot?.stop()
})

test("two projects that share a folder name stay apart in a stack: each is named by its parent, and the one chosen as primary is the new chat's checkout", async ({ page }) => {
  if (!boot) throw new Error("boot failed")
  await page.setViewportSize({ width: 1440, height: 900 })
  await page.goto(boot.baseUrl)
  const rail = page.locator("[data-sidebar]")
  await rail.getByRole("group", { name: "Sidebar view" }).getByRole("button", { name: "By project" }).click()
  await rail.getByRole("button", { name: "New stack" }).click()

  const panel = rail.locator("form").filter({ has: page.getByRole("textbox", { name: "Stack name" }) })
  await expect(panel.getByRole("button", { name: ALPHA, exact: true })).toHaveCount(1)
  await expect(panel.getByRole("button", { name: BETA, exact: true })).toHaveCount(1)
  await panel.getByRole("textbox", { name: "Stack name" }).fill(STACK)
  await panel.getByRole("button", { name: ALPHA, exact: true }).click()
  await panel.getByRole("button", { name: BETA, exact: true }).click()
  await expect(panel.getByRole("button", { name: BETA, exact: true })).toHaveAttribute("aria-pressed", "true")
  await panel.getByRole("textbox", { name: "Stack name" }).press("Enter")
  await expect(panel).toHaveCount(0)

  const stackRow = rail.locator("li, div").filter({ hasText: STACK }).filter({ has: page.getByRole("button", { name: /New chat/ }) }).last()
  await stackRow.getByRole("button", { name: /New chat/ }).click()
  const create = page.getByRole("button", { name: `Create chat in ${STACK}` })
  await expect(create).toBeVisible()
  await expect(page.getByRole("radio", { name: `Set ${ALPHA} as primary` })).toHaveCount(1)
  await expect(page.getByRole("combobox", { name: `Worktree for ${BETA}` })).toHaveCount(1)
  await page.getByRole("radio", { name: `Set ${BETA} as primary` }).check()
  await create.click()

  await expect(page).toHaveURL(/\/chat\//)
  await page.getByRole("textbox", { name: "Chat input" }).click()
  await page.keyboard.press("ControlOrMeta+b")
  await expect(page.getByRole("region", { name: "Inspector" }).locator("header")).toContainText(BETA)
})
