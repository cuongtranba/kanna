import { test, expect, type Browser, type BrowserContext, type Page, type WebSocketRoute } from "@playwright/test"
import { bootKanna, type KannaBoot } from "#e2e/boot.ts"
import { fixtureSessions, seedWorkspace } from "#e2e/workspace-fixture.ts"
import { wsCommand } from "#e2e/ws-command.ts"

let boot: KannaBoot | undefined
const projectIds = new Map<string, string>()

test.beforeAll(async ({ browser }) => {
  boot = await bootKanna({ seed: async (home) => { await seedWorkspace(home, 0) } })
  const page = await browser.newPage()
  await page.goto(boot.baseUrl)
  await page.waitForSelector("[data-sidebar]", { state: "attached" })
  await wsCommand(page, "import", { type: "sessions.importClaudeSession", sessionIds: fixtureSessions(0).map((session) => session.id) })
  await page.goto(`${boot.baseUrl}/projects`)
  const saved = page.getByRole("region", { name: "Saved" })
  for (const name of ["alpha", "beta"]) {
    const id = (await saved.getByRole("button", { name: new RegExp(`kanna-app · ${name}`) }).getAttribute("data-directory-result"))?.replace("project:", "")
    if (!id) throw new Error(`fixture project missing: ${name}`)
    projectIds.set(name, id)
  }
  await page.close()
})

test.afterAll(async () => {
  await boot?.stop()
})

function projectUrl(name: string, section = ""): string {
  if (!boot) throw new Error("boot failed")
  return `${boot.baseUrl}/projects/${projectIds.get(name)}${section}`
}

function composer(page: Page) {
  return page.getByRole("textbox", { name: "What should the session do?" })
}

async function openProject(page: Page, name: string) {
  await page.goto(projectUrl(name))
  await expect(page.getByRole("heading", { level: 1 })).toHaveText(`kanna-app · ${name}`)
  await expect(composer(page)).toBeVisible()
}

interface HeldStarts {
  forward: boolean
  holding: boolean
  sends: Array<{ id: string; content: string }>
  held: string[]
  route: WebSocketRoute | null
}

async function holdStartAnswers(page: Page, forward: boolean): Promise<HeldStarts> {
  const state: HeldStarts = { forward, holding: true, sends: [], held: [], route: null }
  const heldIds = new Set<string>()
  await page.routeWebSocket(/\/ws$/, (socket) => {
    state.route = socket
    const server = socket.connectToServer()
    socket.onMessage((message) => {
      const text = typeof message === "string" ? message : message.toString()
      const envelope = JSON.parse(text)
      if (envelope.type === "command" && envelope.command?.type === "chat.send") {
        state.sends.push({ id: envelope.id, content: envelope.command.content })
        if (state.holding) {
          heldIds.add(envelope.id)
          if (!state.forward) {
            state.held.push(text)
            return
          }
        }
      }
      server.send(message)
    })
    server.onMessage((message) => {
      const text = typeof message === "string" ? message : message.toString()
      const envelope = JSON.parse(text)
      if (typeof envelope.id === "string" && heldIds.has(envelope.id)) {
        state.held.push(text)
        return
      }
      socket.send(message)
    })
  })
  return state
}

function unconfirmed(page: Page) {
  return page.getByRole("group", { name: "Unconfirmed start" })
}

function idTag(chatId: string): string {
  return `#${chatId.replaceAll("-", "").slice(0, 8)}`
}

async function sendHeld(page: Page, starts: HeldStarts, text: string) {
  const before = starts.held.length
  await composer(page).fill(text)
  await page.getByRole("button", { name: "Start and send" }).click()
  await expect.poll(() => starts.held.length).toBe(before + 1)
}

async function twoTabs(browser: Browser): Promise<{ context: BrowserContext; first: Page; second: Page }> {
  const context = await browser.newContext({ viewport: { width: 1440, height: 900 } })
  return { context, first: await context.newPage(), second: await context.newPage() }
}

test("a start draft typed in one tab survives a reload after another tab, opened earlier, changes a filter", async ({ browser }) => {
  const { context, first, second } = await twoTabs(browser)
  await openProject(first, "alpha")
  await openProject(second, "alpha")
  await composer(first).fill("alpha draft from the first tab")
  await second.getByRole("navigation", { name: "Project sections" }).getByRole("button", { name: "Sessions" }).click()
  await second.locator("[data-session-filters]").getByRole("button", { name: /Idle/ }).click()
  await first.reload()
  await expect(composer(first)).toHaveValue("alpha draft from the first tab")
  await second.reload()
  await expect(second.locator("[data-session-filters]").getByRole("button", { name: /Idle/ })).toHaveAttribute("aria-pressed", "true")
  await context.close()
})

test("a start draft typed in one tab survives a reload after another tab writes a draft for the same-named project", async ({ browser }) => {
  const { context, first, second } = await twoTabs(browser)
  await openProject(first, "alpha")
  await openProject(second, "beta")
  await composer(first).fill("alpha draft only")
  await composer(second).fill("beta draft only")
  await first.reload()
  await expect(composer(first)).toHaveValue("alpha draft only")
  await second.reload()
  await expect(composer(second)).toHaveValue("beta draft only")
  await first.goto(projectUrl("beta"))
  await expect(first.getByRole("heading", { level: 1 })).toHaveText("kanna-app · beta")
  await expect(composer(first)).toHaveValue("")
  await first.goBack()
  await expect(composer(first)).toHaveValue("alpha draft only")
  await context.close()
})

test("a start Kanna carried out but never confirmed before a reload comes back unconfirmed, lists the session it made by id without opening it, and is never sent twice", async ({ browser }) => {
  const context = await browser.newContext({ viewport: { width: 1440, height: 900 } })
  const page = await context.newPage()
  const starts = await holdStartAnswers(page, true)
  await openProject(page, "alpha")
  await sendHeld(page, starts, "alpha start answered too late")
  const chatId = JSON.parse(starts.held[0] ?? "{}").result?.chatId
  expect(typeof chatId).toBe("string")
  await page.reload()
  await expect(composer(page)).toHaveValue("alpha start answered too late")
  const notice = unconfirmed(page)
  await expect(notice.getByRole("status")).toContainText("Kanna cannot tell which one, if any, holds this message")
  await expect(page).toHaveURL(new RegExp(`/projects/${projectIds.get("alpha")}$`))
  await expect(page.getByRole("button", { name: "Start and send" })).toBeDisabled()
  await notice.getByRole("listitem").filter({ hasText: idTag(chatId) }).getByRole("button").click()
  await expect(page).toHaveURL(new RegExp(`/chat/${chatId}$`))
  await page.goBack()
  await expect(composer(page)).toHaveValue("alpha start answered too late")
  await notice.getByRole("button", { name: "Discard this copy" }).click()
  await expect(composer(page)).toHaveValue("")
  await page.reload()
  await expect(composer(page)).toHaveValue("")
  await expect(notice).toHaveCount(0)
  expect(starts.sends).toHaveLength(1)
  await context.close()
})

test("a start that never reached Kanna stays unconfirmed across two reloads and is sent again only after the user keeps it", async ({ browser }) => {
  const context = await browser.newContext({ viewport: { width: 1440, height: 900 } })
  const page = await context.newPage()
  const starts = await holdStartAnswers(page, false)
  await openProject(page, "beta")
  await sendHeld(page, starts, "beta start lost on the way")
  await page.reload()
  await page.reload()
  await expect(composer(page)).toHaveValue("beta start lost on the way")
  const notice = unconfirmed(page)
  await expect(notice.getByRole("status")).toContainText("No new session has appeared in")
  await expect(notice.getByRole("listitem")).toHaveCount(0)
  const start = page.getByRole("button", { name: "Start and send" })
  await expect(start).toBeDisabled()
  await notice.getByRole("button", { name: "Keep as a new draft" }).click()
  await expect(notice).toHaveCount(0)
  starts.holding = false
  await start.click()
  await expect(page).toHaveURL(/\/chat\/[^/]+$/)
  await page.goBack()
  await expect(composer(page)).toHaveValue("")
  expect(starts.sends.map((send) => send.content)).toEqual(["beta start lost on the way", "beta start lost on the way"])
  await context.close()
})

test("regression: text B typed before the reload is kept when the unconfirmed copy of A is dismissed, and A stays readable until then", async ({ browser }) => {
  const context = await browser.newContext({ viewport: { width: 1440, height: 900 } })
  const page = await context.newPage()
  const starts = await holdStartAnswers(page, false)
  await openProject(page, "alpha")
  await sendHeld(page, starts, "A: the message that was sent")
  await composer(page).fill("B: typed while waiting")
  await page.reload()
  await expect(composer(page)).toHaveValue("B: typed while waiting")
  const notice = unconfirmed(page)
  await expect(notice.getByRole("blockquote")).toHaveText("A: the message that was sent")
  await expect(notice.getByRole("button", { name: "Copy the sent text" })).toBeVisible()
  await expect(notice.getByRole("button", { name: "Keep as a new draft" })).toHaveCount(0)
  await notice.getByRole("button", { name: "Dismiss the sent copy, keep my edit" }).click()
  await expect(notice).toHaveCount(0)
  await expect(composer(page)).toHaveValue("B: typed while waiting")
  await page.reload()
  await expect(composer(page)).toHaveValue("B: typed while waiting")
  await expect(notice).toHaveCount(0)
  expect(starts.sends).toHaveLength(1)
  await context.close()
})

test("regression: text B typed after the reload survives dismissing the sent copy, and a cleared field gets A back only on request", async ({ browser }) => {
  const context = await browser.newContext({ viewport: { width: 1440, height: 900 } })
  const page = await context.newPage()
  const starts = await holdStartAnswers(page, false)
  await openProject(page, "beta")
  await sendHeld(page, starts, "A: sent from beta")
  await page.reload()
  await composer(page).fill("B: typed after the reload")
  const notice = unconfirmed(page)
  await notice.getByRole("button", { name: "Dismiss the sent copy, keep my edit" }).click()
  await expect(composer(page)).toHaveValue("B: typed after the reload")
  await composer(page).fill("")
  await page.reload()
  await expect(composer(page)).toHaveValue("")
  await expect(notice).toHaveCount(0)
  await openProject(page, "alpha")
  await sendHeld(page, starts, "A2: sent then cleared")
  await composer(page).fill("")
  await page.reload()
  await expect(composer(page)).toHaveValue("")
  await expect(notice.getByRole("blockquote")).toHaveCount(0)
  await notice.getByRole("button", { name: "Put the sent text back" }).click()
  await expect(composer(page)).toHaveValue("A2: sent then cleared")
  expect(starts.sends).toHaveLength(2)
  await context.close()
})

test("two tabs starting sessions side by side in one project: the reloaded tab lists both new sessions by id and opens only the one chosen", async ({ browser }) => {
  const { context, first, second } = await twoTabs(browser)
  const starts = await holdStartAnswers(first, true)
  await openProject(first, "alpha")
  await openProject(second, "alpha")
  await sendHeld(first, starts, "first tab start, answer held")
  const heldChatId = JSON.parse(starts.held[0] ?? "{}").result?.chatId
  await composer(second).fill("second tab start, answered")
  await second.getByRole("button", { name: "Start and send" }).click()
  await expect(second).toHaveURL(/\/chat\/[^/]+$/)
  const otherChatId = second.url().split("/chat/")[1] ?? ""
  expect(otherChatId).not.toBe(heldChatId)
  await first.reload()
  const notice = unconfirmed(first)
  await expect(notice.getByRole("listitem").filter({ hasText: idTag(heldChatId) })).toHaveCount(1)
  await expect(notice.getByRole("listitem").filter({ hasText: idTag(otherChatId) })).toHaveCount(1)
  await expect(first).toHaveURL(new RegExp(`/projects/${projectIds.get("alpha")}$`))
  await expect(composer(first)).toHaveValue("first tab start, answer held")
  await notice.getByRole("listitem").filter({ hasText: idTag(heldChatId) }).getByRole("button").click()
  await expect(first).toHaveURL(new RegExp(`/chat/${heldChatId}$`))
  expect(starts.sends).toHaveLength(1)
  await context.close()
})

test("an unconfirmed start belongs to its project: another project's draft is untouched and the notice comes back with its owner", async ({ browser }) => {
  const context = await browser.newContext({ viewport: { width: 1440, height: 900 } })
  const page = await context.newPage()
  const starts = await holdStartAnswers(page, false)
  await openProject(page, "alpha")
  await sendHeld(page, starts, "alpha unconfirmed")
  await page.reload()
  await openProject(page, "beta")
  await expect(unconfirmed(page)).toHaveCount(0)
  await composer(page).fill("beta draft stays")
  await openProject(page, "alpha")
  await unconfirmed(page).getByRole("button", { name: "Discard this copy" }).click()
  await expect(composer(page)).toHaveValue("")
  await openProject(page, "beta")
  await expect(composer(page)).toHaveValue("beta draft stays")
  expect(starts.sends).toHaveLength(1)
  await context.close()
})

test("a connection lost before Kanna answers leaves the start unconfirmed, not failed, without a reload", async ({ browser }) => {
  const context = await browser.newContext({ viewport: { width: 1440, height: 900 } })
  const page = await context.newPage()
  const starts = await holdStartAnswers(page, false)
  await openProject(page, "beta")
  await sendHeld(page, starts, "beta start cut off")
  await starts.route?.close()
  const notice = unconfirmed(page)
  await expect(notice.getByRole("status")).toContainText("lost its connection")
  await expect(page.getByRole("alert").filter({ hasText: "Disconnected" })).toHaveCount(0)
  await expect(composer(page)).toHaveValue("beta start cut off")
  await expect(page.getByRole("button", { name: "Start and send" })).toBeDisabled()
  expect(starts.sends).toHaveLength(1)
  await context.close()
})

test("when the browser refuses to store the draft, the composer says a reload would lose it, and the notice clears once storage has room again", async ({ browser }) => {
  const context = await browser.newContext({ viewport: { width: 1440, height: 900 } })
  const page = await context.newPage()
  await openProject(page, "alpha")
  await page.evaluate(() => {
    const chunk = "x".repeat(256 * 1024)
    for (let index = 0; ; index += 1) {
      try {
        sessionStorage.setItem(`quota-filler-${index}`, chunk)
      } catch {
        break
      }
    }
    let small = "x".repeat(1024)
    for (let index = 0; small.length > 0; index += 1) {
      try {
        sessionStorage.setItem(`quota-tail-${index}`, small)
      } catch {
        small = small.slice(0, small.length >> 1)
      }
    }
  })
  await composer(page).fill("a draft the full storage cannot hold")
  const unsaved = page.getByRole("status").filter({ hasText: "This browser would not save the draft, so a reload here would lose it." })
  await expect(unsaved).toBeVisible()
  await expect(composer(page)).toHaveValue("a draft the full storage cannot hold")
  await page.evaluate(() => {
    for (const key of Object.keys(sessionStorage)) if (key.startsWith("quota-")) sessionStorage.removeItem(key)
  })
  await composer(page).fill("a draft with room again")
  await expect(unsaved).toHaveCount(0)
  await page.reload()
  await expect(composer(page)).toHaveValue("a draft with room again")
  await context.close()
})

test("seven same-titled sessions started from several tabs are all offered after a reload, reachable one by one with the keyboard, named apart, and only the chosen one opens", async ({ browser }) => {
  const context = await browser.newContext({ viewport: { width: 1440, height: 900 } })
  const first = await context.newPage()
  const starts = await holdStartAnswers(first, true)
  await openProject(first, "alpha")
  await sendHeld(first, starts, "same title start")
  const heldChatId: string = JSON.parse(starts.held[0] ?? "{}").result?.chatId ?? ""
  expect(heldChatId).not.toBe("")
  const chatIds = [heldChatId]
  for (let index = 0; index < 6; index += 1) {
    const tab = await context.newPage()
    await openProject(tab, "alpha")
    await composer(tab).fill("same title start")
    await tab.getByRole("button", { name: "Start and send" }).click()
    await expect(tab).toHaveURL(/\/chat\/[^/]+$/)
    chatIds.push(tab.url().split("/chat/")[1] ?? "")
    await tab.close()
  }
  await first.reload()
  const opens = unconfirmed(first).getByRole("list").getByRole("button")
  await expect(opens).toHaveCount(7)
  const names = await opens.allTextContents()
  expect(new Set(names).size).toBe(7)
  for (const chatId of chatIds) await expect(opens.filter({ hasText: idTag(chatId) })).toHaveCount(1)
  await opens.first().focus()
  const reached = [await first.evaluate(() => document.activeElement?.textContent ?? "")]
  for (let index = 1; index < 7; index += 1) {
    await first.keyboard.press("Tab")
    reached.push(await first.evaluate(() => document.activeElement?.textContent ?? ""))
  }
  expect(reached).toEqual(names)
  await opens.filter({ hasText: idTag(heldChatId) }).focus()
  await first.keyboard.press("Enter")
  await expect(first).toHaveURL(new RegExp(`/chat/${heldChatId}$`))
  expect(starts.sends).toHaveLength(1)
  await context.close()
})
