import { test, expect, type Page, type WebSocketRoute } from "@playwright/test"
import { bootKanna, type KannaBoot } from "#e2e/boot.ts"
import { fixtureAgentPrompts, HOLD_MARK } from "#e2e/fixture-agent/index.ts"
import { fixtureSessions, seedWorkspace } from "#e2e/workspace-fixture.ts"
import { wsCommand } from "#e2e/ws-command.ts"

let boot: KannaBoot | undefined
const chatIds: string[] = []

test.beforeAll(async ({ browser }) => {
  boot = await bootKanna({ seed: async (home) => { await seedWorkspace(home, 0) }, agent: "fixture" })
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
  const input = page.getByRole("textbox", { name: "Session input" })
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
  await expect(page.getByRole("textbox", { name: "Session input" })).toContainText("Thêm phát hiện tiếng Việt")
  await page.keyboard.press("Enter")
  await expect(page.getByText("Fixture agent reply: Xin chào")).toBeVisible()
  await expect.poll(async () => (await promptsSent()).slice(before)).toEqual(["Xin chào\nThêm phát hiện tiếng Việt"])
})

for (const key of ["Enter", "Space"]) {
  test(`regression: ${key} on the focused Send button sends the draft once, and ${key} on the focused Stop button stops the turn, both returning focus to the composer`, async ({ page }) => {
    const input = await openSession(page, 0)
    const before = (await promptsSent()).length
    const prompt = `${HOLD_MARK} sent with ${key} from the button`
    await page.keyboard.insertText(prompt)
    await page.getByRole("button", { name: "Send message" }).focus()
    await page.keyboard.press(key)
    const stop = page.getByRole("button", { name: "Stop", exact: true })
    await expect(stop).toBeEnabled()
    await expect(input).toHaveText("")
    await expect(input).toBeFocused()
    await stop.focus()
    await page.keyboard.press(key)
    await expect(stop).toHaveCount(0)
    await expect(input).toBeFocused()
    expect((await promptsSent()).slice(before)).toEqual([prompt])
  })
}

test("regression: a mouse press dragged off Send keeps the draft, a click an assistive tool then dispatches without a press sends it once and stops the turn, and a mouse click sends once without stopping", async ({ page }) => {
  const input = await openSession(page, 0)
  const before = (await promptsSent()).length
  const send = page.getByRole("button", { name: "Send message" })
  const stop = page.getByRole("button", { name: "Stop", exact: true })
  const prompts = [`${HOLD_MARK} sent by an assistive click`, `${HOLD_MARK} sent by the mouse`]
  await page.keyboard.insertText(prompts[0] ?? "")
  await send.hover()
  await page.mouse.down()
  await input.hover()
  await page.mouse.up()
  await expect(send).toBeEnabled()
  await expect(input).toHaveText(prompts[0] ?? "")
  expect((await promptsSent()).slice(before)).toEqual([])
  await send.dispatchEvent("click", { detail: 1 })
  await expect(stop).toBeEnabled()
  await expect(input).toHaveText("")
  await stop.dispatchEvent("click", { detail: 1 })
  await expect(stop).toHaveCount(0)
  await input.click()
  await page.keyboard.insertText(prompts[1] ?? "")
  await send.click()
  await expect.poll(async () => (await promptsSent()).slice(before)).toEqual(prompts)
  await expect(stop).toBeEnabled()
  await stop.click()
  await expect(stop).toHaveCount(0)
  expect((await promptsSent()).slice(before)).toEqual(prompts)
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
  await page.getByRole("textbox", { name: "Session input" }).click()
  await page.keyboard.insertText("Summarise the rail notes")
  await page.keyboard.press("Enter")
  await expect(page.getByText(/^Fixture agent reply: Summarise the rail notes/)).toBeVisible()
})

test("an image pasted and a file dropped into the composer upload inline, a file dropped on the transcript joins the attachments, and all send with the prompt", async ({ page }) => {
  await openSession(page, 2)
  const input = page.getByRole("textbox", { name: "Session input" })
  await input.evaluate((element) => {
    const data = new DataTransfer()
    data.items.add(new File([new Uint8Array([137, 80, 78, 71, 13, 10, 26, 10])], "rail-shot.png", { type: "image/png" }))
    element.dispatchEvent(new ClipboardEvent("paste", { clipboardData: data, bubbles: true, cancelable: true }))
  })
  await expect(input.getByText("rail-shot.png")).toBeVisible()
  const dropOn = async (target: ReturnType<Page["locator"]>, name: string) => {
    const data = await page.evaluateHandle((fileName) => {
      const transfer = new DataTransfer()
      transfer.items.add(new File(["Pinned 4, Recent 12"], fileName, { type: "text/plain" }))
      return transfer
    }, name)
    for (const type of ["dragenter", "dragover", "drop"]) await target.dispatchEvent(type, { dataTransfer: data })
  }
  await dropOn(input, "composer-drop.txt")
  await expect(input.getByText("composer-drop.txt")).toBeVisible()
  await dropOn(page.locator("[data-message-id]").first(), "transcript-drop.txt")
  await expect(page.getByRole("button", { name: /Remove transcript-drop\.txt/ })).toBeVisible()
  const before = (await promptsSent()).length
  await input.click()
  await page.keyboard.press("End")
  await page.keyboard.insertText(" Compare the three files")
  await page.keyboard.press("Enter")
  await expect.poll(async () => (await promptsSent()).length).toBe(before + 1)
  const prompt = (await promptsSent()).at(-1) ?? ""
  for (const name of ["rail-shot.png", "composer-drop.txt", "transcript-drop.txt"]) expect(prompt).toContain(name)
})

test("an upload interrupted after its first chunk resumes from the server's offset on Retry instead of starting over", async ({ page }) => {
  await openSession(page, 1)
  const chunk = 8 * 1024 * 1024
  const size = chunk + 512 * 1024
  const creates: string[] = []
  const patches: { offset: string | null; bytes: number }[] = []
  let interrupt = true
  await page.route("**/api/projects/*/uploads/tus**", async (route) => {
    const request = route.request()
    if (request.method() === "POST") creates.push(request.url())
    if (request.method() === "PATCH") {
      patches.push({ offset: await request.headerValue("upload-offset"), bytes: request.postDataBuffer()?.length ?? 0 })
      if (interrupt && patches.length === 2) {
        interrupt = false
        await route.fulfill({ status: 403, body: "Connection dropped by fixture" })
        return
      }
    }
    await route.fallback()
  })
  const chooser = page.waitForEvent("filechooser")
  await page.getByRole("button", { name: "Add attachment" }).click()
  await (await chooser).setFiles({ name: "rail-trace.log", mimeType: "text/plain", buffer: Buffer.alloc(size, 97) })
  const retry = page.getByRole("button", { name: "Retry uploading rail-trace.log" })
  await expect(retry).toBeVisible()
  await retry.click()
  await expect(page.getByRole("button", { name: /Remove rail-trace\.log/ })).toBeVisible()
  expect(creates).toHaveLength(1)
  expect(patches.map((patch) => patch.offset)).toEqual(["0", String(chunk), String(chunk)])
  expect(patches.at(-1)?.bytes).toBe(size - chunk)
})

test("before the first turn, the model picker's provider list names the controls each provider lacks, switching removes them, and switching back starts from the default model with its own controls", async ({ page }) => {
  if (!boot) throw new Error("boot failed")
  await page.setViewportSize({ width: 1280, height: 800 })
  await page.goto(`${boot.baseUrl}/chat/${chatIds[0]}`)
  await page.getByRole("button", { name: "New session", exact: true }).click()
  await expect(page.getByText("What are we building?").filter({ visible: true })).toHaveCount(1)
  const control = (label: string) => page.getByRole("button", { name: label, exact: true }).filter({ visible: true })
  const modelPicker = (model: string, provider = "Claude Code") => control(`${model}, ${provider}`)
  await modelPicker("Opus 5.5").click()
  await page.getByRole("button", { name: /^Sonnet 4\.6/ }).filter({ visible: true }).last().click()
  await expect(control("200k")).toHaveCount(1)
  await modelPicker("Sonnet 4.6").click()
  const providers = page.getByRole("group", { name: "Provider" })
  const provider = (name: string) => providers.getByRole("button", { name: new RegExp(`^${name}`) })
  await expect(provider("Codex")).toContainText("No context window choice")
  await expect(provider("Antigravity")).toContainText("No context window choice")
  await expect(provider("Claude Code")).not.toContainText("choice")
  await provider("Codex").click()
  await expect(control("200k")).toHaveCount(0)
  await expect(control("Standard")).toHaveCount(1)
  await expect(provider("Claude Code")).toContainText("No speed choice")
  await provider("Claude Code").click()
  await expect(modelPicker("Opus 5.5")).toHaveCount(1)
  await expect(control("Standard")).toHaveCount(0)
  await expect(control("200k")).toHaveCount(0)
  await page.getByRole("group", { name: "Model" }).getByRole("button", { name: /^Sonnet 4\.6/ }).click()
  await expect(control("200k")).toHaveCount(1)
  expect(await promptsSent()).not.toContain("")
})

test("the model picker names the controls a model lacks, and picking it removes them until a model that has them is picked again", async ({ page }) => {
  if (!boot) throw new Error("boot failed")
  await page.setViewportSize({ width: 1280, height: 800 })
  await page.goto(`${boot.baseUrl}/chat/${chatIds[0]}`)
  await page.getByRole("button", { name: "New session", exact: true }).click()
  await expect(page.getByText("What are we building?").filter({ visible: true })).toHaveCount(1)
  const control = (label: string) => page.getByRole("button", { name: label, exact: true }).filter({ visible: true })
  const modelPicker = (model: string, provider = "Claude Code") => control(`${model}, ${provider}`)
  const modelItem = (label: string) => page.getByRole("button", { name: new RegExp(`^${label}`) }).filter({ visible: true }).last()
  await expect(control("200k")).toHaveCount(0)
  await modelPicker("Opus 5.5").click()
  await expect(modelItem("Sonnet 4.6")).not.toContainText("choice")
  await modelItem("Sonnet 4.6").click()
  await expect(control("200k")).toHaveCount(1)
  await modelPicker("Sonnet 4.6").click()
  await expect(modelItem("Haiku 4.5")).toContainText("No context window choice")
  await expect(modelItem("Opus 5.5")).toContainText("No context window choice")
  await modelItem("Haiku 4.5").click()
  await expect(control("200k")).toHaveCount(0)
  await modelPicker("Haiku 4.5").click()
  await expect(modelItem("Opus 5.5")).not.toContainText("choice")
  await expect(modelItem("Sonnet 4.6")).not.toContainText("choice")
  await modelItem("Sonnet 4.6").click()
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
  await page.getByRole("textbox", { name: "Session input" }).click()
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
