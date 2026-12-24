import { test, expect } from "@playwright/test"
import { bootKanna, type KannaBoot } from "#e2e/boot.ts"
import { fixtureAgentProgressTicks, STREAM_MARK } from "#e2e/fixture-agent/index.ts"
import { fixtureSessions, seedWorkspace } from "#e2e/workspace-fixture.ts"
import { wsCommand } from "#e2e/ws-command.ts"

const RELOAD_TOPICS: ReadonlySet<string> = new Set(["chat", "project-git", "project-commands"])
const sessions = fixtureSessions(0)

let boot: KannaBoot | undefined
const chatIds: string[] = []

test.beforeAll(async ({ browser }) => {
  boot = await bootKanna({ agent: "fixture", seed: async (home) => { await seedWorkspace(home, 0) } })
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
  for (const [index, session] of sessions.entries()) {
    await page.goto(`${boot.baseUrl}/chat/${chatIds[index] ?? ""}`)
    await expect(replyOf(session.title)).toBeVisible()
  }
  await page.goto(boot.baseUrl)
  await expect(page.getByRole("tab", { name: "Home" })).toHaveAttribute("aria-selected", "true")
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

test("a session that kept working in a background tab opens at its newest message", async ({ page }) => {
  if (!boot) throw new Error("boot failed")
  const home = boot.kannaHome
  const [working, other] = chatIds
  await page.setViewportSize({ width: 1440, height: 900 })
  await page.goto(`${boot.baseUrl}/chat/${working}`)
  await expect(page.getByText(`Fixture reply for: ${sessions[0]?.title ?? ""}`).filter({ visible: true })).toBeVisible()
  await page.goto(`${boot.baseUrl}/chat/${other}`)
  await expect(page.getByText(`Fixture reply for: ${sessions[1]?.title ?? ""}`).filter({ visible: true })).toBeVisible()
  await wsCommand(page, "send", { type: "chat.send", chatId: working, content: `${STREAM_MARK} keep working in the background` })
  await expect.poll(() => fixtureAgentProgressTicks(home), { timeout: 60_000 }).toBeGreaterThan(40)
  const seen = await fixtureAgentProgressTicks(home)
  await page.locator(`[role="tab"][data-tab-id*="${working}"]`).click()
  const newestVisibleTick = async () => {
    const shown = await page.locator("[data-transcript-scroller]").getByText(/^Fixture progress \d+$/).filter({ visible: true }).allTextContents()
    return Math.max(0, ...shown.map((text) => Number(text.replace(/\D/g, ""))))
  }
  await expect.poll(newestVisibleTick).toBeGreaterThanOrEqual(seen)
  await expect(page.getByText(new RegExp(`^Fixture progress ${String(await newestVisibleTick())}$`)).filter({ visible: true }).last()).toBeInViewport()
  await wsCommand(page, "cancel", { type: "chat.cancel", chatId: working })
})
