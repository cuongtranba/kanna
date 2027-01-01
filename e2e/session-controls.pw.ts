import { test, expect, type Page } from "@playwright/test"
import { bootKanna, type KannaBoot } from "#e2e/boot.ts"
import { fixtureSessions, seedWorkspace } from "#e2e/workspace-fixture.ts"
import { wsCommand } from "#e2e/ws-command.ts"

const TITLE = "Review sidebar layout for the session rail"
const RENAMED = "Rail layout review, renamed"
const OTHER = "Review sidebar spacing on mobile"

let boot: KannaBoot | undefined
const chatIds = new Map<string, string>()

test.beforeAll(async ({ browser }) => {
  boot = await bootKanna({ seed: async (home) => { await seedWorkspace(home, 0) } })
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

function chatId(): string {
  const id = chatIds.get(TITLE)
  if (!id) throw new Error("fixture chat missing")
  return id
}

function idOf(title: string): string {
  const id = chatIds.get(title)
  if (!id) throw new Error(`fixture chat missing: ${title}`)
  return id
}

function row(page: Page) {
  return page.locator(`[data-sidebar] [data-chat-id="${chatId()}"]`).first()
}

function otherRow(page: Page) {
  return page.locator(`[data-sidebar] [data-chat-id="${idOf(OTHER)}"]`).first()
}

async function expectOtherUntouched(page: Page) {
  await expect(otherRow(page)).toContainText(OTHER)
  await expect(otherRow(page).getByLabel("Pinned")).toHaveCount(0)
  await expect(otherRow(page).getByLabel("Silenced")).toHaveCount(0)
  await expect(otherRow(page).getByLabel("Per-session permission override active")).toHaveCount(0)
  await expect(page.locator('[role="tab"][aria-selected="false"]').filter({ hasText: OTHER })).toBeVisible()
}

async function rowMenu(page: Page, item: string) {
  await row(page).click({ button: "right" })
  await page.getByRole("menuitem", { name: item }).click()
}

test("pin, rename, silence and a permission override show on the session's row, tab and header without a reload", async ({ page }) => {
  if (!boot) throw new Error("boot failed")
  await page.setViewportSize({ width: 1440, height: 900 })
  await page.goto(`${boot.baseUrl}/chat/${idOf(OTHER)}`)
  await expect(page.getByRole("heading", { level: 2, name: OTHER, exact: true })).toBeVisible()
  await row(page).click()
  await expect(page).toHaveURL(`${boot.baseUrl}/chat/${chatId()}`)
  const selectedTab = page.locator('[role="tab"][aria-selected="true"]')
  await expect(selectedTab).toContainText(TITLE)
  await expect(page.getByRole("heading", { level: 2, name: TITLE, exact: true })).toBeVisible()
  await expectOtherUntouched(page)
  const navigations: string[] = []
  page.on("framenavigated", (frame) => { if (frame === page.mainFrame()) navigations.push(frame.url()) })

  await rowMenu(page, "Pin to top")
  await expect(row(page).getByLabel("Pinned")).toBeVisible()
  await expect(page.locator("[data-sidebar]").getByText("Pinned", { exact: true })).toBeVisible()
  await expect(page.getByRole("button", { name: "Unpin", exact: true })).toBeVisible()
  await expectOtherUntouched(page)

  await rowMenu(page, "Rename")
  const rename = page.getByRole("dialog", { name: "Rename session" })
  await rename.getByRole("textbox").fill(RENAMED)
  await rename.getByRole("button", { name: "Rename" }).click()
  await expect(row(page)).toContainText(RENAMED)
  await expect(selectedTab).toContainText(RENAMED)
  await expect(page.getByRole("heading", { level: 2, name: RENAMED, exact: true })).toBeVisible()
  await expectOtherUntouched(page)

  await page.locator("[data-chat-navbar]").getByRole("button", { name: "More actions" }).filter({ visible: true }).click()
  await page.getByRole("menuitem", { name: "Silence notifications" }).click()
  await expect(row(page).getByLabel("Silenced")).toBeVisible()
  await expect(page.locator("[data-chat-navbar]").getByRole("button", { name: /^Unsilence/ })).toBeVisible()
  await expectOtherUntouched(page)
  await page.locator("[data-chat-navbar]").getByRole("button", { name: /^Unsilence/ }).click()
  await expect(row(page).getByLabel("Silenced")).toHaveCount(0)

  await rowMenu(page, "Permissions…")
  const policy = page.getByRole("dialog", { name: `Permissions — ${RENAMED}` })
  await policy.getByRole("button", { name: "Auto-deny" }).click()
  await policy.getByRole("button", { name: "Apply" }).click()
  await expect(row(page).getByLabel("Per-session permission override active")).toBeVisible()
  await expectOtherUntouched(page)
  await rowMenu(page, "Permissions…")
  await page.getByRole("dialog", { name: `Permissions — ${RENAMED}` }).getByRole("button", { name: "Reset to defaults" }).click()
  await expect(row(page).getByLabel("Per-session permission override active")).toHaveCount(0)

  await rowMenu(page, "Unpin")
  await expect(row(page).getByLabel("Pinned")).toHaveCount(0)
  await expect(page.getByRole("button", { name: "Pin", exact: true })).toBeVisible()
  await expectOtherUntouched(page)
  expect(navigations).toEqual([])
})

test("Fork opens a new session that carries the transcript, and the original stays in the rail", async ({ page }) => {
  if (!boot) throw new Error("boot failed")
  await page.setViewportSize({ width: 1440, height: 900 })
  await page.goto(`${boot.baseUrl}/chat/${chatId()}`)
  await expect(row(page)).toBeVisible()
  await rowMenu(page, "Fork")
  await expect.poll(() => new URL(page.url()).pathname).not.toBe(`/chat/${chatId()}`)
  expect(new URL(page.url()).pathname).toMatch(/^\/chat\/[0-9a-f-]{36}$/)
  await expect(page.getByText(TITLE, { exact: true }).filter({ visible: true }).first()).toBeVisible()
  await expect(row(page)).toBeVisible()
})

test("Open in Finder asks the server to open this session's folder and nothing else", async ({ page }) => {
  if (!boot) throw new Error("boot failed")
  const kannaHome = boot.kannaHome
  const opened: Array<{ action?: string; localPath?: string }> = []
  await page.routeWebSocket(/\/ws$/, (socket) => {
    const server = socket.connectToServer()
    socket.onMessage((message) => {
      const text = typeof message === "string" ? message : message.toString()
      if (text.includes('"system.openExternal"')) {
        const envelope = JSON.parse(text)
        opened.push({ action: envelope.command?.action, localPath: envelope.command?.localPath })
        socket.send(JSON.stringify({ v: 1, type: "ack", id: envelope.id, result: null }))
        return
      }
      server.send(message)
    })
  })
  await page.setViewportSize({ width: 1440, height: 900 })
  await page.goto(`${boot.baseUrl}/chat/${chatId()}`)
  await expect(row(page)).toBeVisible()
  await rowMenu(page, "Open in Finder")
  await expect.poll(() => opened).toEqual([{ action: "open_finder", localPath: `${kannaHome}/work/alpha/kanna-app` }])
})
