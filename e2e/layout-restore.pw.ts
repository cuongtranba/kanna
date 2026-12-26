import { test, expect, type Page } from "@playwright/test"
import { bootKanna, type KannaBoot } from "#e2e/boot.ts"
import { fixtureSessions, seedWorkspace } from "#e2e/workspace-fixture.ts"
import { wsCommand } from "#e2e/ws-command.ts"

const RAIL = "Review sidebar layout for the session rail"
const PALETTE = "Refine the command palette shortcuts"

let boot: KannaBoot | undefined
const chatIds = new Map<string, string>()

test.beforeAll(async ({ browser }) => {
  boot = await bootKanna({
    seed: async (home) => {
      await seedWorkspace(home, 0)
    },
  })
  const page = await browser.newPage()
  await page.goto(boot.baseUrl)
  await page.waitForSelector("[data-sidebar]", { state: "attached" })
  const sessions = fixtureSessions(0)
  const imported = JSON.parse(await wsCommand(page, "import", { type: "sessions.importClaudeSession", sessionIds: sessions.map((session) => session.id) }))
  const results: Array<{ chatId?: string }> = imported.result?.results ?? []
  sessions.forEach((session, index) => {
    const chatId = results[index]?.chatId
    if (chatId) chatIds.set(session.title, chatId)
  })
  await page.close()
})

test.afterAll(async () => {
  await boot?.stop()
})

function chatTab(title: string) {
  return { tabId: `chat_${chatIds.get(title)}`, target: { kind: "chat", chatId: chatIds.get(title) }, createdAt: 0 }
}

async function persistLayout(page: Page, stored: object) {
  await page.addInitScript((value) => {
    if (window.sessionStorage.getItem("layout-seeded")) return
    window.sessionStorage.setItem("layout-seeded", "1")
    window.localStorage.setItem("pane-layouts", value)
  }, JSON.stringify(stored))
}

test("a layout saved by an older version is set aside and the deep link opens its session in a single pane", async ({ page }) => {
  if (!boot) throw new Error("boot failed")
  await persistLayout(page, {
    state: { layout: { root: { kind: "split", panes: ["left", "right"] }, active: "left" }, nodeSequence: 7 },
    version: 1,
  })
  await page.goto(`${boot.baseUrl}/chat/${chatIds.get(RAIL)}`)
  await expect(page.getByRole("heading", { level: 2, name: RAIL, exact: true })).toBeVisible()
  await expect(page.locator("[data-pane-id]")).toHaveCount(1)
  await expect(page).toHaveURL(new RegExp(`/chat/${chatIds.get(RAIL)}$`))
})

test("a saved tab for a page that no longer exists is dropped while the other tabs, panes and focus survive a reload, and closing the focused tab hands the URL to the session left", async ({ page }) => {
  if (!boot) throw new Error("boot failed")
  await persistLayout(page, {
    state: {
      layout: {
        root: { kind: "group", id: "group-1", direction: "horizontal", sizes: [0.5, 0.5], children: [
          { kind: "pane", id: "pane-1", tabs: [{ tabId: "page_retired", target: { kind: "page", page: "retired-dashboard", path: "/retired-dashboard" }, createdAt: 0 }, chatTab(RAIL)], focusedTabId: "page_retired" },
          { kind: "pane", id: "pane-2", tabs: [chatTab(PALETTE)], focusedTabId: chatTab(PALETTE).tabId },
        ] },
        focusedPaneId: "pane-2",
      },
      nodeSequence: 2,
      recentTabIds: [],
    },
    version: 2,
  })
  await page.setViewportSize({ width: 1440, height: 900 })
  await page.goto(`${boot.baseUrl}/chat/${chatIds.get(PALETTE)}`)
  const panes = page.locator("[data-pane-id]")
  await expect(panes).toHaveCount(2)
  await expect(page.getByRole("tab", { name: /retired/i })).toHaveCount(0)
  await expect(panes.first().getByRole("tab", { name: new RegExp(RAIL) })).toHaveAttribute("aria-selected", "true")
  await expect(panes.last().getByRole("tab", { name: new RegExp(PALETTE) })).toHaveAttribute("aria-selected", "true")

  await page.reload()
  await expect(panes).toHaveCount(2)
  await expect(page.getByRole("tab", { name: /retired/i })).toHaveCount(0)
  await expect(page).toHaveURL(new RegExp(`/chat/${chatIds.get(PALETTE)}$`))

  const palette = panes.last().getByRole("tab", { name: new RegExp(PALETTE) })
  await palette.focus()
  await page.keyboard.press("Delete")
  await expect(panes).toHaveCount(1)
  await expect(page).toHaveURL(new RegExp(`/chat/${chatIds.get(RAIL)}$`))
  await expect(page.getByRole("heading", { level: 2, name: RAIL, exact: true })).toBeVisible()
})

test("a saved layout holding one session in two panes is restored with that session in one pane only, and every other tab kept", async ({ page }) => {
  if (!boot) throw new Error("boot failed")
  await persistLayout(page, {
    state: {
      layout: {
        root: { kind: "group", id: "group-1", direction: "horizontal", sizes: [0.34, 0.33, 0.33], children: [
          { kind: "pane", id: "pane-1", tabs: [chatTab(RAIL)], focusedTabId: chatTab(RAIL).tabId },
          { kind: "pane", id: "pane-2", tabs: [chatTab(RAIL), chatTab(PALETTE)], focusedTabId: chatTab(RAIL).tabId },
          { kind: "pane", id: "pane-3", tabs: [chatTab(RAIL)], focusedTabId: chatTab(RAIL).tabId },
        ] },
        focusedPaneId: "pane-3",
      },
      nodeSequence: 3,
      recentTabIds: [],
    },
    version: 2,
  })
  await page.setViewportSize({ width: 1440, height: 900 })
  await page.goto(`${boot.baseUrl}/chat/${chatIds.get(RAIL)}`)
  const panes = page.locator("[data-pane-id]")
  await expect(panes).toHaveCount(2)
  await expect(page.locator("[role=tab][data-tab-id]").filter({ hasText: RAIL })).toHaveCount(1)
  await expect(panes.first().getByRole("tab", { name: new RegExp(RAIL) })).toHaveAttribute("aria-selected", "true")
  await expect(panes.last().getByRole("tab", { name: new RegExp(PALETTE) })).toHaveAttribute("aria-selected", "true")
  await page.reload()
  await expect(panes).toHaveCount(2)
  await expect(page.locator("[role=tab][data-tab-id]").filter({ hasText: RAIL })).toHaveCount(1)
})

test("a session still opens when the browser has no storage space left", async ({ page }) => {
  if (!boot) throw new Error("boot failed")
  await page.addInitScript(() => {
    for (let size = 4_194_304; size >= 1; size = Math.floor(size / 2)) {
      try {
        window.localStorage.setItem(`filler-${size}`, "x".repeat(size))
      } catch {
        continue
      }
    }
  })
  await page.goto(`${boot.baseUrl}/chat/${chatIds.get(RAIL)}`)
  await expect(page.getByRole("heading", { level: 2, name: RAIL, exact: true })).toBeVisible()
  expect(await page.evaluate(() => window.localStorage.getItem("pane-layouts"))).toBeNull()
})
