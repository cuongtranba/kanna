import { test, expect, type Locator, type Page } from "@playwright/test"
import { mkdir, writeFile } from "node:fs/promises"
import { join } from "node:path"
import { bootKanna, type KannaBoot } from "#e2e/boot.ts"
import { fixtureAgentPrompts } from "#e2e/fixture-agent/index.ts"
import { fixtureSessions, seedWorkspace } from "#e2e/workspace-fixture.ts"
import { wsCommand } from "#e2e/ws-command.ts"

let boot: KannaBoot | undefined
const chatIds: string[] = []
const titles: string[] = []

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
  titles.push(...sessions.map((session) => session.title))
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
  files: string[][]
  held: HeldSend[]
  policy: SendPolicy
}

async function routeSends(page: Page): Promise<SendLog> {
  const log: SendLog = { contents: [], files: [], held: [], policy: "pass" }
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
        const attachments: Array<{ displayName?: string }> = envelope.command.attachments ?? []
        log.files.push(attachments.map((attachment) => String(attachment.displayName)))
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
  return page.getByRole("textbox", { name: "Session input" })
}

function notSent(page: Page): Locator {
  return page.getByRole("group", { name: "Message not sent" })
}

function otherDraft(page: Page): Locator {
  return page.getByRole("group", { name: "Draft from another tab" })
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

async function showChat(page: Page, index: number) {
  await goInApp(page, `/chat/${chatIds[index]}`)
  await expect(page.getByRole("heading", { level: 2, name: titles[index], exact: true })).toBeVisible()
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
  await showChat(page, 1)
  await expect(composerOf(page)).toHaveText("")
  await typeInto(page, "F: unrelated draft")
  sends.held[0]?.reject("send failed")
  await expect(composerOf(page)).toHaveText("F: unrelated draft")
  await expect(chip(page, "e-notes.txt")).toHaveCount(0)
  await expect(notSent(page)).toHaveCount(0)
  await showChat(page, 0)
  await expect(composerOf(page)).toHaveText("E: check the epsilon numbers")
  await expect(chip(page, "e-notes.txt")).toHaveCount(1)
  await composerOf(page).click()
  await page.keyboard.press("End")
  await page.keyboard.press("Enter")
  await expect.poll(() => sends.held.length).toBe(2)
  await goInApp(page, "/")
  await expect(composerOf(page)).toHaveCount(0)
  sends.held[1]?.reject("send failed")
  await showChat(page, 0)
  await expect(composerOf(page)).toHaveText("E: check the epsilon numbers")
  await expect(chip(page, "e-notes.txt")).toHaveCount(1)
  await showChat(page, 1)
  await expect(composerOf(page)).toHaveText("F: unrelated draft")
  await composerOf(page).fill("")
  await showChat(page, 0)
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
  await showChat(page, 1)
  await expect(notSent(page)).toHaveCount(0)
  await typeInto(page, "M: same words elsewhere")
  await page.keyboard.press("Enter")
  await expect(page.getByText("Fixture agent reply: M: same words elsewhere")).toBeVisible()
  await showChat(page, 0)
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

async function savedInBrowser(page: Page, text: string) {
  await expect.poll(() => page.evaluate((needle) => Object.values(localStorage).some((value) => value.includes(needle)), text)).toBe(true)
}

async function reloadedComposer(page: Page, index: number) {
  await page.reload()
  await expect(composerOf(page)).toBeVisible()
  await expect(page).toHaveURL(new RegExp(chatIds[index] ?? "missing"))
}

for (const order of ["late reply first", "typing first"] as const) {
  test(`two tabs open before a send, other chat of the same project (${order}): the message and file typed in the second tab survive a late failure of the first tab's send and a reload of both`, async ({ page, context }) => {
    const other = await context.newPage()
    await openChat(other, 1)
    const sends = await routeSends(page)
    await openChat(page, 0)
    const before = (await promptsSent()).length
    sends.policy = "hold"
    await typeInto(page, "P: held in the first tab")
    await page.keyboard.press("Enter")
    await expect.poll(() => sends.held.length).toBe(1)
    const typeInOther = async () => {
      await attach(other, "p-other.txt", "other notes")
      await typeInto(other, "Q: typed in the second tab")
      await savedInBrowser(other, "Q: typed in the second tab")
    }
    if (order === "typing first") await typeInOther()
    sends.held[0]?.reject("send failed")
    await expect(composerOf(page)).toHaveText("P: held in the first tab")
    await savedInBrowser(page, "P: held in the first tab")
    if (order === "late reply first") await typeInOther()
    await reloadedComposer(other, 1)
    await reloadedComposer(page, 0)
    await expect(composerOf(other)).toHaveText("Q: typed in the second tab")
    await expect(chip(other, "p-other.txt")).toHaveCount(1)
    await expect(composerOf(page)).toHaveText("P: held in the first tab")
    await expect(chip(page, "p-other.txt")).toHaveCount(0)
    expect(sends.contents).toEqual(["P: held in the first tab"])
    expect((await promptsSent()).length).toBe(before)
    await other.close()
  })
}

for (const outcome of ["rejected", "recorded", "discarded"] as const) {
  test(`two tabs open on the same chat before a send: a message and file typed in the second tab outlive the first tab's held send being ${outcome}, after a reload of both, and nothing is sent again`, async ({ page, context }) => {
    const other = await context.newPage()
    await openChat(other, 0)
    const sends = await routeSends(page)
    await openChat(page, 0)
    const before = (await promptsSent()).length
    sends.policy = "hold"
    await typeInto(page, `R: held and ${outcome}`)
    await page.keyboard.press("Enter")
    await expect.poll(() => sends.held.length).toBe(1)
    if (outcome === "discarded") {
      sends.policy = "pass"
      await reloadedComposer(page, 0)
      await expect(notSent(page)).toContainText(`R: held and ${outcome}`)
    }
    await attach(other, "r-other.txt", "other notes")
    await typeInto(other, "S: typed in the second tab")
    await savedInBrowser(other, "S: typed in the second tab")
    if (outcome === "rejected") sends.held[0]?.reject("send failed")
    if (outcome === "recorded") sends.held[0]?.release()
    if (outcome === "discarded") await notSent(page).getByRole("button", { name: /^Discard/ }).click()
    if (outcome === "recorded") await expect(page.getByText(`Fixture agent reply: R: held and ${outcome}`)).toBeVisible()
    else await expect(notSent(page)).toHaveCount(outcome === "rejected" ? 1 : 0)
    await reloadedComposer(other, 0)
    await reloadedComposer(page, 0)
    for (const tab of [other, page]) {
      await expect(composerOf(tab)).toHaveText("S: typed in the second tab")
      await expect(chip(tab, "r-other.txt")).toHaveCount(1)
      if (outcome === "rejected") await expect(notSent(tab)).toContainText(`R: held and ${outcome}`)
      else await expect(notSent(tab)).toHaveCount(0)
    }
    const expectedPrompts = outcome === "recorded" ? before + 1 : before
    expect((await promptsSent()).length).toBe(expectedPrompts)
    expect(sends.contents).toEqual([`R: held and ${outcome}`])
    await other.close()
  })
}

test("two tabs open on the same chat: a message and file the second tab saves before the first tab sends stay with the second tab, are not sent with the first tab's message, and come back after a reload of both", async ({ page, context }) => {
  const other = await context.newPage()
  await openChat(other, 0)
  const sends = await routeSends(page)
  await openChat(page, 0)
  const before = (await promptsSent()).length
  await typeInto(page, "U: sent from the first tab")
  await savedInBrowser(page, "U: sent from the first tab")
  await attach(other, "v-other.txt", "other notes")
  await typeInto(other, "V: saved in the second tab first")
  await savedInBrowser(other, "V: saved in the second tab first")
  await expect(otherDraft(page)).toContainText("V: saved in the second tab first")
  await expect(otherDraft(page)).toContainText("v-other.txt")
  await expect(composerOf(page)).toHaveText("U: sent from the first tab")
  await composerOf(page).press("Enter")
  await expect(page.getByText("Fixture agent reply: U: sent from the first tab")).toBeVisible()
  expect(sends.contents).toEqual(["U: sent from the first tab"])
  expect(sends.files).toEqual([[]])
  await reloadedComposer(other, 0)
  await reloadedComposer(page, 0)
  for (const tab of [other, page]) {
    await expect(composerOf(tab)).toHaveText("V: saved in the second tab first")
    await expect(chip(tab, "v-other.txt")).toHaveCount(1)
    await expect(otherDraft(tab)).toHaveCount(0)
    await expect(notSent(tab)).toHaveCount(0)
  }
  expect(sends.contents).toEqual(["U: sent from the first tab"])
  expect((await promptsSent()).length).toBe(before + 1)
  await other.close()
})

test("two tabs editing the same chat keep both versions: each offers the other, opening one waits until the composer is empty, and only the message shown is sent", async ({ page, context }) => {
  const other = await context.newPage()
  await openChat(other, 1)
  const sends = await routeSends(page)
  await openChat(page, 1)
  const before = (await promptsSent()).length
  await typeInto(page, "W: first tab version")
  await savedInBrowser(page, "W: first tab version")
  await attach(other, "x-other.txt", "other notes")
  await typeInto(other, "X: second tab version")
  await savedInBrowser(other, "X: second tab version")
  await expect(otherDraft(page)).toContainText("X: second tab version")
  await expect(otherDraft(other)).toContainText("W: first tab version")
  const open = otherDraft(page).getByRole("button", { name: /^Open/ })
  await expect(open).toBeDisabled()
  await expect(otherDraft(other).getByRole("button", { name: /^Open/ })).toBeDisabled()
  await expect(chip(page, "x-other.txt")).toHaveCount(0)
  await composerOf(page).press("Enter")
  await expect(page.getByText("Fixture agent reply: W: first tab version")).toBeVisible()
  expect(sends.files).toEqual([[]])
  await expect(otherDraft(other)).toHaveCount(0)
  await expect(composerOf(other)).toHaveText("X: second tab version")
  await expect(open).toBeEnabled()
  await open.click()
  await expect(otherDraft(page)).toHaveCount(0)
  await expect(composerOf(page)).toHaveText("X: second tab version")
  await expect(chip(page, "x-other.txt")).toHaveCount(1)
  await reloadedComposer(page, 1)
  await expect(composerOf(page)).toHaveText("X: second tab version")
  await expect(chip(page, "x-other.txt")).toHaveCount(1)
  await expect(otherDraft(page)).toHaveCount(0)
  expect(sends.contents).toEqual(["W: first tab version"])
  expect((await promptsSent()).length).toBe(before + 1)
  await other.close()
})

async function storedDraftCopies(page: Page, index: number, needle: string): Promise<number> {
  return await page.evaluate(({ chatId, text }) => {
    const parsed = JSON.parse(localStorage.getItem("chat-input-drafts") ?? "{}")
    const slots = parsed?.state?.drafts?.[chatId] ?? {}
    return Object.values(slots).filter((slot) => JSON.stringify(slot).includes(text)).length
  }, { chatId: chatIds[index] ?? "missing", text: needle })
}

for (const outcome of ["recorded", "rejected"] as const) {
  test(`regression: a message and file saved in one tab, taken up by a tab opened later and ${outcome} from there, are not written back by the first tab, before or after a reload, and are sent once`, async ({ page, context }) => {
    const text = `A: saved first, ${outcome} from the later tab`
    await openChat(page, 1)
    await attach(page, "a-first.txt", "first notes")
    await typeInto(page, text)
    await savedInBrowser(page, text)
    const other = await context.newPage()
    const sends = await routeSends(other)
    await openChat(other, 1)
    await expect(composerOf(other)).toHaveText(text)
    await expect(chip(other, "a-first.txt")).toHaveCount(1)
    const before = (await promptsSent()).length
    if (outcome === "rejected") sends.policy = "hold"
    await composerOf(other).press("Enter")
    if (outcome === "rejected") {
      await expect.poll(() => sends.held.length).toBe(1)
      sends.held[0]?.reject("send failed")
      await expect(composerOf(other)).toHaveText(text)
    } else {
      await expect(other.getByText(`Fixture agent reply: ${text}`)).toBeVisible()
    }
    await expect(composerOf(page)).toHaveText("")
    await expect(chip(page, "a-first.txt")).toHaveCount(0)
    await expect.poll(() => storedDraftCopies(page, 1, text)).toBe(outcome === "rejected" ? 1 : 0)
    if (outcome === "recorded") {
      await typeInto(page, "B: typed in the first tab afterwards")
      await savedInBrowser(page, "B: typed in the first tab afterwards")
    }
    await reloadedComposer(page, 1)
    await reloadedComposer(other, 1)
    const kept = outcome === "rejected" ? text : "B: typed in the first tab afterwards"
    for (const tab of [page, other]) {
      await expect(composerOf(tab)).toHaveText(kept)
      await expect(chip(tab, "a-first.txt")).toHaveCount(outcome === "rejected" ? 1 : 0)
      await expect(otherDraft(tab)).toHaveCount(0)
      await expect(notSent(tab)).toHaveCount(0)
    }
    expect(await storedDraftCopies(page, 1, text)).toBe(outcome === "rejected" ? 1 : 0)
    expect(sends.contents).toEqual([text])
    expect((await promptsSent()).length).toBe(outcome === "recorded" ? before + 1 : before)
    await other.close()
  })
}

test("regression: a draft and file another tab discarded from its offer are not written back by the tab that saved them, before or after a reload", async ({ page, context }) => {
  const other = await context.newPage()
  await openChat(other, 1)
  await openChat(page, 1)
  await typeInto(other, "C: kept in the second tab")
  await savedInBrowser(other, "C: kept in the second tab")
  await attach(page, "d-first.txt", "first notes")
  await typeInto(page, "D: saved in the first tab, discarded in the second")
  await savedInBrowser(page, "D: saved in the first tab, discarded in the second")
  await expect(otherDraft(other)).toContainText("D: saved in the first tab, discarded in the second")
  await otherDraft(other).getByRole("button", { name: /^Discard/ }).click()
  await expect(otherDraft(other)).toHaveCount(0)
  await expect(composerOf(page)).toHaveText("")
  await expect(chip(page, "d-first.txt")).toHaveCount(0)
  await expect.poll(() => storedDraftCopies(page, 1, "D: saved in the first tab")).toBe(0)
  await reloadedComposer(page, 1)
  await reloadedComposer(other, 1)
  for (const tab of [page, other]) {
    await expect(composerOf(tab)).toHaveText("C: kept in the second tab")
    await expect(chip(tab, "d-first.txt")).toHaveCount(0)
    await expect(otherDraft(tab)).toHaveCount(0)
  }
  expect(await storedDraftCopies(page, 1, "D: saved in the first tab")).toBe(0)
  await other.close()
})

test("when the browser refuses to save, the composer keeps the message, says a reload would lose it, and saves it once space is back", async ({ page }) => {
  await openChat(page, 1)
  const filled = await page.evaluate(() => {
    let index = 0
    for (const size of [256 * 1024, 16 * 1024, 1024, 64, 1]) {
      const chunk = "x".repeat(size)
      try {
        for (;;) {
          localStorage.setItem(`quota-filler-${index}`, chunk)
          index += 1
        }
      } catch {
        continue
      }
    }
    return index
  })
  expect(filled).toBeGreaterThan(0)
  await typeInto(page, "T: kept while storage is full")
  await expect(page.getByRole("status").filter({ hasText: "This browser would not save the draft" })).toBeVisible()
  await expect(composerOf(page)).toHaveText("T: kept while storage is full")
  await page.evaluate(() => {
    for (const key of Object.keys(localStorage)) if (key.startsWith("quota-filler-")) localStorage.removeItem(key)
  })
  await typeInto(page, " and saved")
  await expect(page.getByRole("status").filter({ hasText: "This browser would not save the draft" })).toHaveCount(0)
  await reloadedComposer(page, 1)
  await expect(composerOf(page)).toHaveText("T: kept while storage is full and saved")
})
