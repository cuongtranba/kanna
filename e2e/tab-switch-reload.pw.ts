import { test, expect } from "@playwright/test"
import { bootKanna, type KannaBoot } from "#e2e/boot.ts"
import { fixtureSessions, seedWorkspace } from "#e2e/workspace-fixture.ts"
import { wsCommand } from "#e2e/ws-command.ts"

const RELOAD_TOPICS: ReadonlySet<string> = new Set(["chat", "project-git", "project-commands"])
const sessions = fixtureSessions(0)

let boot: KannaBoot | undefined
const chatIds: string[] = []

test.beforeAll(async ({ browser }) => {
  boot = await bootKanna({ seed: async (home) => { await seedWorkspace(home, 0) } })
  const page = await browser.newPage()
  await page.goto(boot.baseUrl)
  await page.waitForSelector("[data-sidebar]", { state: "attached" })
  const imported = JSON.parse(await wsCommand(page, "import", { type: "sessions.importClaudeSession", sessionIds: sessions.map((session) => session.id) }))
  for (const result of imported.result?.results ?? []) if (typeof result.chatId === "string") chatIds.push(result.chatId)
  await page.close()
  if (chatIds.length !== sessions.length) throw new Error(`import failed: ${JSON.stringify(imported)}`)
})

test.afterAll(async () => {
  await boot?.stop()
})

test("cycling through seven open sessions and Home shows each one again without reloading it", async ({ page }) => {
  if (!boot) throw new Error("boot failed")
  await page.setViewportSize({ width: 1440, height: 900 })
  const reloads: string[] = []
  page.on("websocket", (socket) => {
    socket.on("framesent", ({ payload }) => {
      const envelope = JSON.parse(String(payload))
      if (envelope.type === "subscribe" && RELOAD_TOPICS.has(envelope.topic.type)) reloads.push(envelope.topic.type)
    })
  })
  const replyOf = (title: string) => page.locator("[data-pane-id]").getByText(`Fixture reply for: ${title}`).filter({ visible: true })
  await page.goto(boot.baseUrl)
  await expect(page.getByRole("heading", { level: 1 }).first()).toBeVisible()
  for (const chatId of chatIds) {
    await page.goto(`${boot.baseUrl}/chat/${chatId}`)
    await expect(page.locator(`[data-tab-id*="${chatId}"][aria-selected="true"]`)).toHaveCount(1)
  }
  const showEvery = async () => {
    for (const [index, session] of sessions.entries()) {
      await page.locator(`[role="tab"][data-tab-id*="${chatIds[index] ?? ""}"]`).click()
      await expect(replyOf(session.title)).toBeVisible()
    }
    await page.getByRole("tab", { name: "Home" }).click()
    await expect(page).toHaveURL(`${boot?.baseUrl ?? ""}/`)
  }
  await showEvery()
  reloads.length = 0
  await showEvery()
  expect(reloads).toEqual([])
})
