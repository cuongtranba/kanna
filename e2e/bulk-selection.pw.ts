import { test, expect, type Page } from "@playwright/test"
import { bootKanna, type KannaBoot } from "#e2e/boot.ts"
import { fixtureSessions, seedWorkspace } from "#e2e/workspace-fixture.ts"
import { wsCommand } from "#e2e/ws-command.ts"

const BULK = 16
const RECENT_LIMIT = 12

let boot: KannaBoot | undefined

test.beforeAll(async ({ browser }) => {
  boot = await bootKanna({ seed: async (home) => { await seedWorkspace(home, BULK) } })
  const page = await browser.newPage()
  await page.goto(boot.baseUrl)
  await page.waitForSelector("[data-sidebar]", { state: "attached" })
  const sessions = fixtureSessions(BULK)
  const imported = JSON.parse(await wsCommand(page, "import", { type: "sessions.importClaudeSession", sessionIds: sessions.map((session) => session.id) }))
  const results: Array<{ chatId?: string }> = imported.result?.results ?? []
  await page.close()
  if (results.filter((result) => typeof result.chatId === "string").length !== sessions.length) throw new Error("import failed")
})

test.afterAll(async () => {
  await boot?.stop()
})

function railRows(page: Page) {
  return page.locator('[data-sidebar] section[aria-label$="sessions"] [data-chat-id]')
}

function showAllToggle(page: Page) {
  return page.locator("[data-sidebar] button[aria-expanded]").filter({ hasText: /Show|Recent|fewer|all/i })
}

test("a bulk archive or delete acts only on the selected sessions still shown, so sessions hidden by collapsing the list are never touched", async ({ page }) => {
  if (!boot) throw new Error("boot failed")
  await page.setViewportSize({ width: 1440, height: 900 })
  await page.goto(boot.baseUrl)
  await page.waitForSelector("[data-sidebar]", { state: "attached" })
  await page.locator("[data-sidebar]").getByRole("button", { name: "Select", exact: true }).click()

  await showAllToggle(page).click()
  await expect(showAllToggle(page)).toHaveAttribute("aria-expanded", "true")
  const total = await railRows(page).count()
  expect(total).toBeGreaterThan(RECENT_LIMIT)
  await page.getByRole("button", { name: "Select all" }).click()
  await expect(page.getByText(`${total} selected`)).toBeVisible()

  await showAllToggle(page).click()
  await expect(showAllToggle(page)).toHaveAttribute("aria-expanded", "false")
  await expect(railRows(page)).toHaveCount(RECENT_LIMIT)
  await expect(page.getByText(`${RECENT_LIMIT} selected`)).toBeVisible()

  await page.getByRole("button", { name: "Delete", exact: true }).click()
  const confirm = page.getByRole("alertdialog").or(page.getByRole("dialog"))
  await expect(confirm).toContainText(`Delete ${RECENT_LIMIT} sessions?`)
  await confirm.getByRole("button", { name: "Cancel" }).click()
  await expect(confirm).toHaveCount(0)
  await expect(page.getByText(`${RECENT_LIMIT} selected`)).toBeVisible()

  await page.getByRole("button", { name: "Archive", exact: true }).click()
  await expect(page.getByText(/\d+ selected/)).toHaveCount(0)
  await expect(railRows(page)).toHaveCount(total - RECENT_LIMIT)
  await expect(showAllToggle(page)).toHaveCount(0)
})
