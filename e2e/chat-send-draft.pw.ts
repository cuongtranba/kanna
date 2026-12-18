import { test, expect, type Locator, type Page } from "@playwright/test"
import { mkdir, writeFile } from "node:fs/promises"
import { join } from "node:path"
import { bootKanna, type KannaBoot } from "./boot"
import { fixtureAgentPrompts } from "./fixture-agent"
import { fixtureSessions, seedWorkspace } from "./workspace-fixture"
import { wsCommand } from "./ws-command"

let boot: KannaBoot | undefined
const chatIds: string[] = []

test.beforeAll(async ({ browser }) => {
  boot = await bootKanna({
    agent: "fixture",
    seed: async (home) => {
      await seedWorkspace(home, 0)
      await mkdir(join(home, "work/alpha/kanna-app/src/rail"), { recursive: true })
      await writeFile(join(home, "work/alpha/kanna-app/src/rail/rail-width.ts"), "export const RAIL_WIDTH = 240\n")
    },
  })
  const page = await browser.newPage()
  await page.goto(boot.baseUrl)
  await page.waitForSelector("[data-sidebar]", { state: "attached" })
  const sessions = fixtureSessions(0).filter((session) => session.project === "work/alpha/kanna-app").slice(0, 2)
  const imported = JSON.parse(await wsCommand(page, "import", { type: "sessions.importClaudeSession", sessionIds: sessions.map((session) => session.id) }))
  for (const result of imported.result?.results ?? []) if (result.chatId) chatIds.push(result.chatId)
  await page.close()
  if (chatIds.length < 2) throw new Error(`import failed: ${JSON.stringify(imported)}`)
})

test.afterAll(async () => {
  await boot?.stop()
})

type SendPolicy = "pass" | "hold" | "swallow-reply"

interface HeldSend {
  content: string
  reject: (message: string) => void
  release: () => void
}

interface SendLog {
  contents: string[]
  held: HeldSend[]
  policy: SendPolicy
}

async function routeSends(page: Page): Promise<SendLog> {
  const log: SendLog = { contents: [], held: [], policy: "pass" }
  const swallowed = new Set<string>()
  await page.routeWebSocket(/\/ws$/, (socket) => {
    const server = socket.connectToServer()
    server.onMessage((message) => {
      const envelope = JSON.parse(typeof message === "string" ? message : message.toString())
      if (typeof envelope.id === "string" && swallowed.has(envelope.id)) return
      socket.send(message)
    })
    socket.onMessage((message) => {
      const envelope = JSON.parse(typeof message === "string" ? message : message.toString())
      if (envelope.type === "command" && envelope.command?.type === "chat.send") {
        const content = String(envelope.command.content)
        log.contents.push(content)
        if (log.policy === "hold") {
          log.held.push({
            content,
            reject: (reason) => socket.send(JSON.stringify({ v: 1, type: "error", id: envelope.id, message: reason })),
            release: () => server.send(message),
          })
          return
        }
        if (log.policy === "swallow-reply") swallowed.add(envelope.id)
      }
      server.send(message)
    })
  })
  return log
}

function composerOf(page: Page): Locator {
  return page.getByRole("textbox", { name: "Chat input" })
}

function notSent(page: Page): Locator {
  return page.getByRole("group", { name: "Message not sent" })
}

function chip(page: Page, name: string): Locator {
  return page.getByRole("button", { name: new RegExp(`^Remove ${name.replace(".", "\\.")}`) })
}

async function openChat(page: Page, index: number) {
  if (!boot) throw new Error("boot failed")
  await page.setViewportSize({ width: 1280, height: 800 })
  await page.goto(`${boot.baseUrl}/chat/${chatIds[index]}`)
  await composerOf(page).click()
}

async function goInApp(page: Page, path: string) {
  await page.evaluate((target) => {
    window.history.pushState({}, "", target)
    window.dispatchEvent(new PopStateEvent("popstate"))
  }, path)
}

async function attach(page: Page, name: string, body: string) {
  const chooser = page.waitForEvent("filechooser")
  await page.getByRole("button", { name: "Add attachment" }).click()
  await (await chooser).setFiles({ name, mimeType: "text/plain", buffer: Buffer.from(body) })
  await expect(chip(page, name)).toBeVisible()
}

async function typeInto(page: Page, text: string) {
  await composerOf(page).click()
  await page.keyboard.insertText(text)
}

async function promptsSent(): Promise<string[]> {
  if (!boot) throw new Error("boot failed")
  return await fixtureAgentPrompts(boot.kannaHome)
}

test("a send that fails after another message and file were added keeps that message and file, and offers the failed one apart with only its own file", async ({ page }) => {
  const sends = await routeSends(page)
  await openChat(page, 0)
  const before = (await promptsSent()).length
  sends.policy = "hold"
  await attach(page, "a-notes.txt", "alpha notes")
  await typeInto(page, "A: summarise the alpha notes")
  await page.keyboard.press("Enter")
  await expect.poll(() => sends.held.length).toBe(1)
  await expect(composerOf(page)).toHaveText("")
  await expect(chip(page, "a-notes.txt")).toHaveCount(0)
  await attach(page, "b-notes.txt", "beta notes")
  await typeInto(page, "B: list the beta risks")
  sends.held[0]?.reject("send failed")
  await expect(notSent(page)).toContainText("A: summarise the alpha notes")
  await expect(notSent(page)).toContainText("a-notes.txt")
  await expect(notSent(page)).toContainText("send failed")
  await expect(composerOf(page)).toHaveText("B: list the beta risks")
  await expect(chip(page, "b-notes.txt")).toHaveCount(1)
  await expect(chip(page, "a-notes.txt")).toHaveCount(0)
  const restore = notSent(page).getByRole("button", { name: /^Restore/ })
  await expect(restore).toBeDisabled()
  await chip(page, "b-notes.txt").click()
  await composerOf(page).fill("")
  await expect(restore).toBeEnabled()
  await restore.click()
  await expect(notSent(page)).toHaveCount(0)
  await expect(composerOf(page)).toHaveText("A: summarise the alpha notes")
  await expect(chip(page, "a-notes.txt")).toHaveCount(1)
  await expect(chip(page, "b-notes.txt")).toHaveCount(0)
  expect(sends.contents).toEqual(["A: summarise the alpha notes"])
  expect((await promptsSent()).length).toBe(before)
})

test("a send that fails while the composer was left alone comes back exactly, with its file mention and attachment, and sends once when asked", async ({ page }) => {
  const sends = await routeSends(page)
  await openChat(page, 1)
  const before = (await promptsSent()).length
  sends.policy = "hold"
  await attach(page, "c-notes.txt", "gamma notes")
  await composerOf(page).click()
  await page.keyboard.type("Check @rail-wid")
  await page.getByRole("listbox", { name: "Mentions" }).getByRole("option", { name: "src/rail/rail-width.ts" }).click()
  await page.keyboard.type(" before resizing")
  const mention = composerOf(page).locator("[data-lexical-decorator='true']")
  await expect(mention).toHaveCount(1)
  await page.keyboard.press("Enter")
  await expect.poll(() => sends.held.length).toBe(1)
  await expect(composerOf(page)).toHaveText("")
  sends.held[0]?.reject("send failed")
  await expect(mention).toHaveCount(1)
  await expect(composerOf(page)).toContainText("before resizing")
  await expect(chip(page, "c-notes.txt")).toHaveCount(1)
  await expect(notSent(page)).toHaveCount(0)
  sends.policy = "pass"
  await composerOf(page).click()
  await page.keyboard.press("End")
  await page.keyboard.press("Enter")
  await expect.poll(async () => (await promptsSent()).length).toBe(before + 1)
  const prompt = (await promptsSent()).at(-1) ?? ""
  expect(prompt).toContain("src/rail/rail-width.ts")
  expect(prompt).toContain("before resizing")
  expect(prompt).toContain("c-notes.txt")
  await expect(composerOf(page)).toHaveText("")
})

test("typing and then clearing the composer while a send is held counts as an edit, so the failed message waits beside the empty composer", async ({ page }) => {
  const sends = await routeSends(page)
  await openChat(page, 0)
  sends.policy = "hold"
  await typeInto(page, "D: draft the changelog")
  await page.keyboard.press("Enter")
  await expect.poll(() => sends.held.length).toBe(1)
  await typeInto(page, "x")
  await composerOf(page).fill("")
  sends.held[0]?.reject("send failed")
  await expect(notSent(page)).toContainText("D: draft the changelog")
  await expect(composerOf(page)).toHaveText("")
  await notSent(page).getByRole("button", { name: /^Restore/ }).click()
  await expect(composerOf(page)).toHaveText("D: draft the changelog")
  await expect(notSent(page)).toHaveCount(0)
  await composerOf(page).fill("")
})

test("a late failure lands only in its own session: not in another session of the same project shown meanwhile, and also after the chat page was left", async ({ page }) => {
  if (!boot) throw new Error("boot failed")
  const sends = await routeSends(page)
  await openChat(page, 0)
  sends.policy = "hold"
  await attach(page, "e-notes.txt", "epsilon notes")
  await typeInto(page, "E: check the epsilon numbers")
  await page.keyboard.press("Enter")
  await expect.poll(() => sends.held.length).toBe(1)
  await goInApp(page, `/chat/${chatIds[1]}`)
  await expect(composerOf(page)).toHaveText("")
  await typeInto(page, "F: unrelated draft")
  sends.held[0]?.reject("send failed")
  await expect(composerOf(page)).toHaveText("F: unrelated draft")
  await expect(chip(page, "e-notes.txt")).toHaveCount(0)
  await expect(notSent(page)).toHaveCount(0)
  await goInApp(page, `/chat/${chatIds[0]}`)
  await expect(composerOf(page)).toHaveText("E: check the epsilon numbers")
  await expect(chip(page, "e-notes.txt")).toHaveCount(1)
  await composerOf(page).click()
  await page.keyboard.press("End")
  await page.keyboard.press("Enter")
  await expect.poll(() => sends.held.length).toBe(2)
  await goInApp(page, "/")
  await expect(composerOf(page)).toHaveCount(0)
  sends.held[1]?.reject("send failed")
  await goInApp(page, `/chat/${chatIds[0]}`)
  await expect(composerOf(page)).toHaveText("E: check the epsilon numbers")
  await expect(chip(page, "e-notes.txt")).toHaveCount(1)
  await goInApp(page, `/chat/${chatIds[1]}`)
  await expect(composerOf(page)).toHaveText("F: unrelated draft")
  await composerOf(page).fill("")
  await goInApp(page, `/chat/${chatIds[0]}`)
  await chip(page, "e-notes.txt").click()
  await composerOf(page).fill("")
})

test("a send confirmed after another message was typed keeps that message and adds nothing to the composer", async ({ page }) => {
  const sends = await routeSends(page)
  await openChat(page, 1)
  sends.policy = "hold"
  await typeInto(page, "G: rename the rail tokens")
  await page.keyboard.press("Enter")
  await expect.poll(() => sends.held.length).toBe(1)
  await typeInto(page, "H: then the header")
  sends.held[0]?.release()
  await expect(page.getByText("Fixture agent reply: G: rename the rail tokens")).toBeVisible()
  await expect(composerOf(page)).toHaveText("H: then the header")
  await expect(notSent(page)).toHaveCount(0)
  await composerOf(page).fill("")
})

test("after a reload before any reply, the unsent message is never put back into the composer or sent again, and stays offered until dismissed", async ({ page }) => {
  const sends = await routeSends(page)
  await openChat(page, 0)
  const before = (await promptsSent()).length
  sends.policy = "hold"
  await typeInto(page, "I: audit the drawer")
  await page.keyboard.press("Enter")
  await expect.poll(() => sends.held.length).toBe(1)
  sends.policy = "pass"
  await page.reload()
  const unconfirmed = notSent(page)
  await expect(unconfirmed).toContainText("I: audit the drawer")
  await expect(unconfirmed).toContainText("Not confirmed as sent")
  await expect(composerOf(page)).toHaveText("")
  await page.waitForLoadState("networkidle")
  expect(sends.contents).toEqual(["I: audit the drawer"])
  expect((await promptsSent()).length).toBe(before)
  await unconfirmed.getByRole("button", { name: /^Discard/ }).click()
  await expect(notSent(page)).toHaveCount(0)
  await page.reload()
  await expect(composerOf(page)).toHaveText("")
  await expect(notSent(page)).toHaveCount(0)
  expect(sends.contents).toEqual(["I: audit the drawer"])
})

async function holdAndReload(page: Page, sends: SendLog) {
  await expect.poll(() => sends.held.length).toBeGreaterThan(0)
  sends.policy = "pass"
  sends.held = []
  await page.reload()
  await expect(composerOf(page)).toBeVisible()
}

test("a message never delivered stays offered when another message with the same text but a different file is delivered", async ({ page }) => {
  const sends = await routeSends(page)
  await openChat(page, 0)
  const before = (await promptsSent()).length
  sends.policy = "hold"
  await attach(page, "a-check.txt", "alpha")
  await typeInto(page, "Check this")
  await page.keyboard.press("Enter")
  await holdAndReload(page, sends)
  await expect(notSent(page)).toContainText("a-check.txt")
  await attach(page, "b-check.txt", "beta")
  await typeInto(page, "Check this")
  await page.keyboard.press("Enter")
  await expect.poll(async () => (await promptsSent()).length).toBe(before + 1)
  await expect(page.getByText("Fixture agent reply: Check this").last()).toBeVisible()
  await expect(notSent(page)).toHaveCount(1)
  await expect(notSent(page)).toContainText("a-check.txt")
  await expect(notSent(page)).not.toContainText("b-check.txt")
  expect(sends.contents).toEqual(["Check this", "Check this"])
  await notSent(page).getByRole("button", { name: /^Discard/ }).click()
  await expect(notSent(page)).toHaveCount(0)
})

test("a file-only message never delivered stays offered when another file-only message is delivered", async ({ page }) => {
  const sends = await routeSends(page)
  await openChat(page, 1)
  const before = (await promptsSent()).length
  sends.policy = "hold"
  await attach(page, "only-a.txt", "only alpha")
  await page.getByRole("button", { name: /^Send/ }).click()
  await holdAndReload(page, sends)
  await expect(notSent(page)).toContainText("only-a.txt")
  await attach(page, "only-b.txt", "only beta")
  await page.getByRole("button", { name: /^Send/ }).click()
  await expect.poll(async () => (await promptsSent()).length).toBe(before + 1)
  await expect(chip(page, "only-b.txt")).toHaveCount(0)
  await page.waitForLoadState("networkidle")
  await expect(notSent(page)).toHaveCount(1)
  await expect(notSent(page)).toContainText("only-a.txt")
  await notSent(page).getByRole("button", { name: /^Discard/ }).click()
})

test("of two sends with the same text, the one the server recorded with a lost reply is dropped after a reload; the one never delivered stays offered and is never sent again", async ({ page }) => {
  const sends = await routeSends(page)
  await openChat(page, 0)
  const before = (await promptsSent()).length
  sends.policy = "hold"
  await typeInto(page, "Same twice")
  await page.keyboard.press("Enter")
  await holdAndReload(page, sends)
  await expect(notSent(page)).toContainText("Same twice")
  sends.policy = "swallow-reply"
  await typeInto(page, "Same twice")
  await page.keyboard.press("Enter")
  await expect.poll(async () => (await promptsSent()).length).toBe(before + 1)
  await expect(page.getByText("Fixture agent reply: Same twice")).toBeVisible()
  sends.policy = "pass"
  await page.reload()
  await expect(composerOf(page)).toBeVisible()
  await page.waitForLoadState("networkidle")
  await expect(notSent(page)).toHaveCount(1)
  await expect(notSent(page)).toContainText("Same twice")
  await expect(composerOf(page)).toHaveText("")
  expect(sends.contents).toEqual(["Same twice", "Same twice"])
  expect((await promptsSent()).length).toBe(before + 1)
  await notSent(page).getByRole("button", { name: /^Discard/ }).click()
  await expect(notSent(page)).toHaveCount(0)
})

test("a draft typed before or after a reload survives discarding the unconfirmed message, and nothing is sent again", async ({ page }) => {
  const sends = await routeSends(page)
  await openChat(page, 1)
  const before = (await promptsSent()).length
  sends.policy = "hold"
  await typeInto(page, "K: first message")
  await page.keyboard.press("Enter")
  await expect.poll(() => sends.held.length).toBe(1)
  await typeInto(page, "K2: typed before reload")
  await holdAndReload(page, sends)
  await expect(composerOf(page)).toHaveText("K2: typed before reload")
  await notSent(page).getByRole("button", { name: /^Discard/ }).click()
  await expect(notSent(page)).toHaveCount(0)
  await expect(composerOf(page)).toHaveText("K2: typed before reload")
  await composerOf(page).fill("")
  sends.policy = "hold"
  await typeInto(page, "L: second message")
  await page.keyboard.press("Enter")
  await holdAndReload(page, sends)
  await typeInto(page, "L2: typed after reload")
  await notSent(page).getByRole("button", { name: /^Discard/ }).click()
  await expect(composerOf(page)).toHaveText("L2: typed after reload")
  await page.waitForLoadState("networkidle")
  expect(sends.contents).toEqual(["K: first message", "L: second message"])
  expect((await promptsSent()).length).toBe(before)
  await composerOf(page).fill("")
})

test("a message unconfirmed in one session stays offered there when the same text is delivered in another session of the same project", async ({ page }) => {
  const sends = await routeSends(page)
  await openChat(page, 0)
  sends.policy = "hold"
  await typeInto(page, "M: same words elsewhere")
  await page.keyboard.press("Enter")
  await holdAndReload(page, sends)
  await expect(notSent(page)).toContainText("M: same words elsewhere")
  await goInApp(page, `/chat/${chatIds[1]}`)
  await expect(notSent(page)).toHaveCount(0)
  await typeInto(page, "M: same words elsewhere")
  await page.keyboard.press("Enter")
  await expect(page.getByText("Fixture agent reply: M: same words elsewhere")).toBeVisible()
  await goInApp(page, `/chat/${chatIds[0]}`)
  await expect(notSent(page)).toContainText("M: same words elsewhere")
  await notSent(page).getByRole("button", { name: /^Discard/ }).click()
})

test("with the session open in two tabs, a held send the server finally records is dropped in the other tab by its own id, and sent only once", async ({ page, context }) => {
  const sends = await routeSends(page)
  await openChat(page, 1)
  const before = (await promptsSent()).length
  sends.policy = "hold"
  await typeInto(page, "N: two tabs")
  await page.keyboard.press("Enter")
  await expect.poll(() => sends.held.length).toBe(1)
  const other = await context.newPage()
  await openChat(other, 1)
  await expect(notSent(other)).toContainText("N: two tabs")
  sends.held[0]?.release()
  await expect(other.getByText("Fixture agent reply: N: two tabs")).toBeVisible()
  await expect(notSent(other)).toHaveCount(0)
  await expect(notSent(page)).toHaveCount(0)
  expect((await promptsSent()).length).toBe(before + 1)
  await other.close()
})


test("a message the server took before a reload, whose reply was lost, is not offered again after the reload", async ({ page }) => {
  const sends = await routeSends(page)
  await openChat(page, 1)
  const before = (await promptsSent()).length
  sends.policy = "swallow-reply"
  await typeInto(page, "J: tidy the footer")
  await page.keyboard.press("Enter")
  await expect.poll(async () => (await promptsSent()).length).toBe(before + 1)
  sends.policy = "pass"
  await page.reload()
  await expect(page.getByText("Fixture agent reply: J: tidy the footer")).toBeVisible()
  await expect(composerOf(page)).toHaveText("")
  await expect(notSent(page)).toHaveCount(0)
  expect(sends.contents).toEqual(["J: tidy the footer"])
})
