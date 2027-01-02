import { test, expect, type Page } from "@playwright/test"
import { readFile } from "node:fs/promises"
import { join } from "node:path"
import { bootKanna, type KannaBoot } from "#e2e/boot.ts"
import { fixtureEgressLog } from "#e2e/fixture-network/index.ts"
import { fixtureSessions, seedWorkspace } from "#e2e/workspace-fixture.ts"
import { wsCommand } from "#e2e/ws-command.ts"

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
  return page.getByRole("textbox", { name: "Session input" }).filter({ visible: true })
}

test("a deep link opens its chat instead of the changelog, a browser that never opened Kanna lands on Home, and only a visit to / after a version change lands on the changelog once", async ({ page, browser }) => {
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
  await expect(first.getByRole("heading", { level: 1, name: HOME_GREETING })).toBeVisible()
  await expect(first).toHaveURL(`${boot.baseUrl}/`)
  await first.evaluate(() => localStorage.setItem("kanna:last-seen-version", "0.0.0"))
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

test("moving around the changelog by link, Back, Forward and reload only reads the local release feed, sends no install, settings or preference change and leaves the settings file as it was", async ({ page }) => {
  if (!boot) throw new Error("boot failed")
  const settingsPath = join(boot.kannaHome, ".kanna", "data", "settings.json")
  const settingsBefore = await readFile(settingsPath, "utf8").catch(() => null)
  const egressBefore = fixtureEgressLog(boot.egressLog).length
  const commands: Array<{ type: string; force?: boolean }> = []
  await page.routeWebSocket(/\/ws$/, (socket) => {
    const server = socket.connectToServer()
    socket.onMessage((message) => {
      const envelope = JSON.parse(typeof message === "string" ? message : message.toString())
      if (envelope.type === "command" && typeof envelope.command?.type === "string") commands.push(envelope.command)
      server.send(message)
    })
  })
  await page.setViewportSize({ width: 1440, height: 900 })
  await page.goto(`${boot.baseUrl}/settings/general`)
  const entry = page.getByRole("group", { name: "Workspace" }).getByRole("button", { name: "Changelog", exact: true })
  await entry.click()
  await expect(page.getByText(RELEASE_NOTE)).toBeVisible()
  await expect(page.getByRole("button", { name: /^(Update|Install|Rollback)$/ }).first()).toBeVisible()
  await page.goBack()
  await expect(page).toHaveURL(`${boot.baseUrl}/settings/general`)
  await page.goForward()
  await expect(page).toHaveURL(`${boot.baseUrl}/settings/changelog`)
  await expect(entry).toHaveAttribute("aria-current", "page")
  await page.reload()
  await expect(page.getByText(RELEASE_NOTE)).toBeVisible()
  await page.goto(`${boot.baseUrl}/chat/${chatId}`)
  await expect(chatInput(page)).toBeVisible()

  const changing = commands.filter((command) =>
    command.type === "update.install" || command.type === "update.reload"
    || command.type.startsWith("settings.write") || command.type.startsWith("preferences."))
  expect(changing).toEqual([])
  expect(commands.some((command) => command.type === "update.check")).toBe(true)
  const served = fixtureEgressLog(boot.egressLog).slice(egressBefore).filter((logged) => logged.outcome === "served")
  expect(new Set(served.map((logged) => logged.url))).toEqual(new Set([RELEASE_FEED]))
  expect(await readFile(settingsPath, "utf8").catch(() => null)).toBe(settingsBefore)
})

test("a silenced chat stays silenced through a server restart, and the rail shows the connection drop and recovery", async ({ page }) => {
  if (!boot || !chatId) throw new Error("boot failed")
  await page.setViewportSize({ width: 1440, height: 900 })
  await page.goto(`${boot.baseUrl}/chat/${chatId}`)
  const row = page.locator(`[data-sidebar] [data-chat-id="${chatId}"]`).first()
  await page.locator("[data-chat-navbar]").getByRole("button", { name: "More actions" }).filter({ visible: true }).click()
  await page.getByRole("menuitem", { name: "Silence notifications" }).click()
  await expect(row.getByLabel("Silenced")).toBeVisible()

  await page.evaluate(() => {
    const seen: string[] = []
    Reflect.set(window, "connectionStates", seen)
    const record = () => {
      const label = document.querySelector('[role="status"][aria-label^="Server "]')?.getAttribute("aria-label") ?? "none"
      if (seen[seen.length - 1] !== label) seen.push(label)
    }
    record()
    setInterval(record, 20)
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
