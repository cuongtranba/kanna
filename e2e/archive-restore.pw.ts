import { test, expect, type Page } from "@playwright/test"
import { bootKanna, type KannaBoot } from "#e2e/boot.ts"
import { fixtureSessions, seedWorkspace } from "#e2e/workspace-fixture.ts"
import { wsCommand } from "#e2e/ws-command.ts"

let boot: KannaBoot | undefined
const chatIds: string[] = []

test.beforeAll(async ({ browser }) => {
  boot = await bootKanna({ seed: async (home) => { await seedWorkspace(home, 0) } })
  const page = await browser.newPage()
  await page.goto(boot.baseUrl)
  await page.waitForSelector("[data-sidebar]", { state: "attached" })
  const sessions = fixtureSessions(0)
  const imported = JSON.parse(await wsCommand(page, "import", { type: "sessions.importClaudeSession", sessionIds: sessions.map((session) => session.id) }))
  const results: Array<{ chatId?: string }> = imported.result?.results ?? []
  for (const result of results) if (typeof result.chatId === "string") chatIds.push(result.chatId)
  await page.close()
  if (chatIds.length !== sessions.length) throw new Error("import failed")
})

test.afterAll(async () => {
  await boot?.stop()
})

function railRows(page: Page) {
  return page.locator('[data-sidebar] section[aria-label$="sessions"] [data-chat-id]')
}

async function railIds(page: Page): Promise<string[]> {
  return railRows(page).evaluateAll((rows) => rows.map((row) => row.getAttribute("data-chat-id") ?? ""))
}

function rowButton(page: Page, chatId: string) {
  return page.locator(`[data-sidebar] section[aria-label$="sessions"] [data-chat-id="${chatId}"] button`).first()
}

function titleOf(chatId: string): string {
  const title = fixtureSessions(0)[chatIds.indexOf(chatId)]?.title
  if (!title) throw new Error(`no fixture title for ${chatId}`)
  return title
}

async function pressedIds(page: Page): Promise<string[]> {
  return railRows(page).evaluateAll((rows) => rows.flatMap((row) => row.querySelector('button[aria-pressed="true"]') ? [row.getAttribute("data-chat-id") ?? ""] : []))
}

test("Shift-click selects the visible rows from the open session down to the clicked one, archiving that range removes exactly those rows, and restoring one from Archived brings back only that session", async ({ page }) => {
  if (!boot) throw new Error("boot failed")
  await page.setViewportSize({ width: 1440, height: 900 })
  await page.goto(`${boot.baseUrl}/chat/${chatIds[0]}`)
  await expect(railRows(page)).toHaveCount(chatIds.length)
  const order = await railIds(page)
  const openIndex = order.indexOf(chatIds[0] ?? "")
  expect(openIndex).toBeGreaterThanOrEqual(0)
  const targetIndex = openIndex + 3 < order.length ? openIndex + 3 : openIndex - 3
  const range = order.slice(Math.min(openIndex, targetIndex), Math.max(openIndex, targetIndex) + 1)
  const kept = order.filter((id) => !range.includes(id))

  await rowButton(page, order[targetIndex] ?? "").click({ modifiers: ["Shift"] })
  await expect(page.getByText(`${range.length} selected`)).toBeVisible()
  expect(await pressedIds(page)).toEqual(range)
  await expect(page).toHaveURL(new RegExp(`/chat/${chatIds[0]}$`))

  await page.getByRole("button", { name: "Archive", exact: true }).click()
  await expect(page.getByText(/\d+ selected/)).toHaveCount(0)
  await expect.poll(() => railIds(page)).toEqual(kept)
  const archived = page.locator("[data-sidebar]").getByRole("button", { name: /^Archived/ })
  await expect(archived).toContainText(String(range.length))

  await archived.click()
  const switcher = page.getByRole("dialog")
  await expect(switcher.getByRole("button", { name: "Archived" })).toHaveAttribute("aria-pressed", "true")
  await expect(switcher.getByRole("option")).toHaveCount(range.length)
  const restored = range[range.length - 1] ?? ""
  await switcher.getByRole("option").filter({ hasText: titleOf(restored) }).click()
  await expect(page).toHaveURL(new RegExp(`/chat/${restored}$`))
  await expect.poll(async () => (await railIds(page)).sort()).toEqual([...kept, restored].sort())
  await expect(archived).toContainText(String(range.length - 1))

  await page.reload()
  await expect.poll(async () => (await railIds(page)).sort()).toEqual([...kept, restored].sort())
  await expect(page.locator("[data-sidebar]").getByRole("button", { name: /^Archived/ })).toContainText(String(range.length - 1))
})

