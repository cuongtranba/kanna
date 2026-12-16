import { test, expect, type Page, type WebSocketRoute } from "@playwright/test"
import { bootKanna, type KannaBoot } from "./boot"
import { fixtureAgentEnv, fixtureAgentPrompts, HOLD_MARK } from "./fixture-agent"
import { fixtureSessions, seedWorkspace } from "./workspace-fixture"
import { wsCommand } from "./ws-command"

let boot: KannaBoot | undefined
const chatIds: string[] = []

test.beforeAll(async ({ browser }) => {
  boot = await bootKanna({ seed: async (home) => { await seedWorkspace(home, 0) }, env: fixtureAgentEnv })
  const page = await browser.newPage()
  await page.goto(boot.baseUrl)
  await page.waitForSelector("[data-sidebar]", { state: "attached" })
  const sessions = fixtureSessions(0).filter((session) => session.project === "work/alpha/kanna-app").slice(0, 3)
  const imported = JSON.parse(await wsCommand(page, "import", { type: "sessions.importClaudeSession", sessionIds: sessions.map((session) => session.id) }))
  for (const result of imported.result?.results ?? []) if (result.chatId) chatIds.push(result.chatId)
  await page.close()
  if (chatIds.length < 3) throw new Error(`import failed: ${JSON.stringify(imported)}`)
})

test.afterAll(async () => {
  await boot?.stop()
})

async function openSession(page: Page, index: number) {
  if (!boot) throw new Error("boot failed")
  await page.goto(`${boot.baseUrl}/chat/${chatIds[index]}`)
  const input = page.getByRole("textbox", { name: "Chat input" })
  await input.click()
  return input
}

async function promptsSent(): Promise<string[]> {
  if (!boot) throw new Error("boot failed")
  return await fixtureAgentPrompts(boot.kannaHome)
}

test("a multiline Vietnamese prompt typed through an IME sends once, exactly as composed, and Enter while composing never sends", async ({ page }) => {
  await openSession(page, 0)
  const before = (await promptsSent()).length
  const cdp = await page.context().newCDPSession(page)
  await cdp.send("Input.imeSetComposition", { text: "Xin chà", selectionStart: 7, selectionEnd: 7 })
  await page.keyboard.press("Enter")
  await cdp.send("Input.insertText", { text: "Xin chào" })
  await page.keyboard.press("Shift+Enter")
  await cdp.send("Input.imeSetComposition", { text: "Thêm phát hiện tiếng Việ", selectionStart: 24, selectionEnd: 24 })
  await page.keyboard.press("Enter")
  await cdp.send("Input.insertText", { text: "Thêm phát hiện tiếng Việt" })
  expect((await promptsSent()).length).toBe(before)
  await expect(page.getByRole("textbox", { name: "Chat input" })).toContainText("Thêm phát hiện tiếng Việt")
  await page.keyboard.press("Enter")
  await expect(page.getByText("Fixture agent reply: Xin chào")).toBeVisible()
  await expect.poll(async () => (await promptsSent()).slice(before)).toEqual(["Xin chào\nThêm phát hiện tiếng Việt"])
})

test("an upload the server blocks can be retried from its chip and then sends with the prompt", async ({ page }) => {
  await openSession(page, 1)
  let blocked = true
  await page.route("**/api/projects/*/uploads/tus**", async (route) => {
    if (blocked && route.request().method() === "POST") {
      await route.fulfill({ status: 403, body: "Upload blocked by fixture" })
      return
    }
    await route.fallback()
  })
  const chooser = page.waitForEvent("filechooser")
  await page.getByRole("button", { name: "Add attachment" }).click()
  await (await chooser).setFiles({ name: "rail-notes.txt", mimeType: "text/plain", buffer: Buffer.from("Pinned 4, Recent 12") })
  const retry = page.getByRole("button", { name: "Retry uploading rail-notes.txt" })
  await expect(retry).toBeVisible()
  blocked = false
  await retry.click()
  await expect(retry).toHaveCount(0)
  await expect(page.getByRole("button", { name: /Remove rail-notes\.txt/ })).toBeVisible()
  await page.getByRole("textbox", { name: "Chat input" }).click()
  await page.keyboard.insertText("Summarise the rail notes")
  await page.keyboard.press("Enter")
  await expect(page.getByText(/^Fixture agent reply: Summarise the rail notes/)).toBeVisible()
})

test("before the first turn, the provider picker names the controls each provider lacks, and switching removes them and brings them back", async ({ page }) => {
  if (!boot) throw new Error("boot failed")
  await page.setViewportSize({ width: 1280, height: 800 })
  await page.goto(`${boot.baseUrl}/chat/${chatIds[0]}`)
  await page.getByRole("button", { name: "New chat", exact: true }).click()
  await expect(page.getByText("What are we building?").filter({ visible: true })).toHaveCount(1)
  const control = (label: string) => page.getByRole("button", { name: label, exact: true }).filter({ visible: true })
  await expect(control("200k")).toHaveCount(1)
  await control("Claude").click()
  const codex = page.getByRole("button", { name: /^Codex/ })
  await expect(codex).toContainText("No context window choice")
  await expect(page.getByRole("button", { name: /^Antigravity/ })).toContainText("No context window choice")
  await expect(page.getByRole("button", { name: /^Claude/ }).filter({ hasText: "choice" })).toHaveCount(0)
  await codex.click()
  await expect(control("200k")).toHaveCount(0)
  await expect(control("Standard")).toHaveCount(1)
  await control("Codex").click()
  await expect(page.getByRole("button", { name: /^Claude/ }).last()).toContainText("No speed choice")
  await page.getByRole("button", { name: /^Claude/ }).last().click()
  await expect(control("200k")).toHaveCount(1)
  await expect(control("Standard")).toHaveCount(0)
  expect(await promptsSent()).not.toContain("")
})

test("the model picker names the controls a model lacks, and picking it removes them until a model that has them is picked again", async ({ page }) => {
  if (!boot) throw new Error("boot failed")
  await page.setViewportSize({ width: 1280, height: 800 })
  await page.goto(`${boot.baseUrl}/chat/${chatIds[0]}`)
  await page.getByRole("button", { name: "New chat", exact: true }).click()
  await expect(page.getByText("What are we building?").filter({ visible: true })).toHaveCount(1)
  const control = (label: string) => page.getByRole("button", { name: label, exact: true }).filter({ visible: true })
  const modelItem = (label: string) => page.getByRole("button", { name: new RegExp(`^${label}`) }).filter({ visible: true }).last()
  await expect(control("200k")).toHaveCount(1)
  await control("Opus 5.5").click()
  await expect(modelItem("Haiku 4.5")).toContainText("No context window choice")
  await expect(modelItem("Sonnet 5.5")).not.toContainText("choice")
  await modelItem("Haiku 4.5").click()
  await expect(control("200k")).toHaveCount(0)
  await control("Haiku 4.5").click()
  await expect(modelItem("Opus 5.5")).not.toContainText("choice")
  await modelItem("Opus 5.5").click()
  await expect(control("200k")).toHaveCount(1)
})

test("a message queued behind a running turn survives a reconnect once, can be removed, and the running turn is never repeated", async ({ page }) => {
  const connections: WebSocketRoute[] = []
  await page.routeWebSocket(/\/ws$/, (socket) => {
    socket.connectToServer()
    connections.push(socket)
  })
  await openSession(page, 2)
  const before = (await promptsSent()).length
  await page.keyboard.insertText(`${HOLD_MARK} audit the rail`)
  await page.keyboard.press("Enter")
  await expect(page.getByText("Fixture agent is working on it.")).toBeVisible()
  await page.getByRole("textbox", { name: "Chat input" }).click()
  await page.keyboard.insertText("then check the spacing")
  await page.keyboard.press("Enter")
  const queued = page.getByRole("button", { name: "Remove queued message" })
  await expect(queued).toHaveCount(1)
  const opened = connections.length
  await connections[opened - 1]?.close()
  await expect.poll(() => connections.length).toBeGreaterThan(opened)
  await expect(page.getByRole("status", { name: "Server connected" })).toBeVisible()
  await expect(queued).toHaveCount(1)
  await expect(page.getByText("then check the spacing")).toHaveCount(1)
  await expect(page.getByText(`${HOLD_MARK} audit the rail`)).toHaveCount(1)
  await queued.focus()
  await page.keyboard.press("Enter")
  await expect(queued).toHaveCount(0)
  await page.getByRole("button", { name: "Stop" }).click()
  await expect(page.getByRole("button", { name: "Stop" })).toHaveCount(0)
  expect((await promptsSent()).slice(before)).toEqual([`${HOLD_MARK} audit the rail`])
  await expect(page.getByText(`${HOLD_MARK} audit the rail`)).toHaveCount(1)
})
