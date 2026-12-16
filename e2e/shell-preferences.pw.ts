import { test, expect, type Page } from "@playwright/test"
import { bootKanna, type KannaBoot } from "./boot"
import { fixtureEgressLog } from "./fixture-network"
import { fixtureSessions, seedWorkspace } from "./workspace-fixture"
import { wsCommand } from "./ws-command"

const TITLE = "Review sidebar layout for the session rail"
const RELEASE_NOTE = "Fixture note: the rail groups sessions by project."
const RELEASE_FEED = "https://api.github.com/repos/cuongtranba/kanna/releases"
const HOME_GREETING = /^(Working late|Good morning|Good afternoon|Good evening)$/

let boot: KannaBoot | undefined
let chatId = ""

test.beforeAll(async ({ browser }) => {
  boot = await bootKanna({ seed: async (home) => { await seedWorkspace(home, 0) } })
  const page = await browser.newPage()
  await page.goto(`${boot.baseUrl}/projects`)
  await page.waitForSelector("[data-sidebar]", { state: "attached" })
  const sessions = fixtureSessions(0)
  const imported = JSON.parse(await wsCommand(page, "import", { type: "sessions.importClaudeSession", sessionIds: sessions.map((session) => session.id) }))
  const results: Array<{ chatId?: string }> = imported.result?.results ?? []
  chatId = results[sessions.findIndex((session) => session.title === TITLE)]?.chatId ?? ""
  await page.close()
})

test.afterAll(async () => {
  await boot?.stop()
})

function chatInput(page: Page) {
  return page.getByRole("textbox", { name: "Chat input" }).filter({ visible: true })
}

test("on a first run a deep link opens its chat instead of the changelog, and only a bare first visit to / lands on the changelog", async ({ page, browser }) => {
  if (!boot || !chatId) throw new Error("boot failed")
  await page.setViewportSize({ width: 1440, height: 900 })
  await page.goto(`${boot.baseUrl}/chat/${chatId}`)
  await expect(chatInput(page)).toBeVisible()
  await expect(page).toHaveURL(`${boot.baseUrl}/chat/${chatId}`)
  await page.goto(boot.baseUrl)
  await expect(page.getByRole("heading", { level: 1, name: HOME_GREETING })).toBeVisible()
  await expect(page).toHaveURL(`${boot.baseUrl}/`)

  const fresh = await browser.newContext({ viewport: { width: 1440, height: 900 } })
  const first = await fresh.newPage()
  await first.goto(boot.baseUrl)
  await expect(first).toHaveURL(`${boot.baseUrl}/settings/changelog`)
  await expect(first.getByText(RELEASE_NOTE)).toBeVisible()
  await first.goto(boot.baseUrl)
  await expect(first.getByRole("heading", { level: 1, name: HOME_GREETING })).toBeVisible()
  await expect(first).toHaveURL(`${boot.baseUrl}/`)
  await fresh.close()
})

test("the changelog opens by URL, from its Workspace group by keyboard and after a reload, lists only published fixture releases, and reads nothing but the local feed", async ({ page }) => {
  if (!boot) throw new Error("boot failed")
  const egressBefore = fixtureEgressLog(boot.egressLog).length
  await page.setViewportSize({ width: 1440, height: 900 })
  await page.goto(`${boot.baseUrl}/settings/changelog`)
  const entry = page.getByRole("group", { name: "Workspace" }).getByRole("button", { name: "Changelog", exact: true })
  await expect(entry).toHaveAttribute("aria-current", "page")
  await expect(page.getByText(RELEASE_NOTE)).toBeVisible()
  await expect(page.getByText("Fixture note: earlier change.")).toBeVisible()
  await expect(page.getByText("Draft that must stay hidden.")).toHaveCount(0)
  await page.reload()
  await expect(entry).toHaveAttribute("aria-current", "page")

  await page.goto(`${boot.baseUrl}/settings/general`)
  await entry.focus()
  await page.keyboard.press("Enter")
  await expect(page).toHaveURL(`${boot.baseUrl}/settings/changelog`)
  await expect(entry).toHaveAttribute("aria-current", "page")
  await expect(page.getByText(RELEASE_NOTE)).toBeVisible()
  const served = fixtureEgressLog(boot.egressLog).slice(egressBefore).filter((logged) => logged.outcome === "served")
  expect(served.length).toBeGreaterThan(0)
  expect(new Set(served.map((logged) => logged.url))).toEqual(new Set([RELEASE_FEED]))
})

test("a silenced chat stays silenced through a server restart, and the rail shows the connection drop and recovery", async ({ page }) => {
  if (!boot || !chatId) throw new Error("boot failed")
  await page.setViewportSize({ width: 1440, height: 900 })
  await page.goto(`${boot.baseUrl}/chat/${chatId}`)
  const row = page.locator(`[data-sidebar] [data-chat-id="${chatId}"]`).first()
  await page.locator("[data-chat-navbar]").getByRole("button", { name: "Silence notifications" }).click()
  await expect(row.getByLabel("Silenced")).toBeVisible()

  await page.evaluate(() => {
    const seen: string[] = []
    Reflect.set(window, "connectionStates", seen)
    setInterval(() => {
      const label = document.querySelector('[role="status"][aria-label^="Server "]')?.getAttribute("aria-label") ?? "none"
      if (seen[seen.length - 1] !== label) seen.push(label)
    }, 20)
  })
  boot = await boot.restart()
  await expect(page.getByRole("status", { name: "Server connected" })).toBeVisible({ timeout: 30_000 })
  const states = await page.evaluate(() => Reflect.get(window, "connectionStates"))
  expect(states[0]).toBe("Server connected")
  expect(states.length).toBeGreaterThanOrEqual(3)
  expect(states.slice(1, -1).every((state: string) => state === "Server connecting" || state === "Server disconnected")).toBe(true)
  expect(states[states.length - 1]).toBe("Server connected")
  await expect(row.getByLabel("Silenced")).toBeVisible()
  await expect(page.locator("[data-chat-navbar]").getByRole("button", { name: "Unsilence notifications" })).toHaveAttribute("aria-pressed", "true")
  await page.reload()
  await expect(row.getByLabel("Silenced")).toBeVisible()
})
