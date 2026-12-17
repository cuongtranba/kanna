import { test, expect, type Browser, type BrowserContext, type Page } from "@playwright/test"
import { bootKanna, type KannaBoot } from "./boot"
import { fixtureSessions, seedWorkspace } from "./workspace-fixture"
import { wsCommand } from "./ws-command"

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
  active: boolean
  sendIds: Set<string>
  held: string[]
}

async function holdStartAnswers(page: Page, forward: boolean): Promise<HeldStarts> {
  const state: HeldStarts = { forward, active: true, sendIds: new Set(), held: [] }
  await page.routeWebSocket(/\/ws$/, (socket) => {
    const server = socket.connectToServer()
    socket.onMessage((message) => {
      const text = typeof message === "string" ? message : message.toString()
      const envelope = JSON.parse(text)
      if (state.active && envelope.type === "command" && envelope.command?.type === "chat.send") {
        state.sendIds.add(envelope.id)
        if (!state.forward) {
          state.held.push(text)
          return
        }
      }
      server.send(message)
    })
    server.onMessage((message) => {
      const text = typeof message === "string" ? message : message.toString()
      const envelope = JSON.parse(text)
      if (typeof envelope.id === "string" && state.sendIds.has(envelope.id)) {
        state.held.push(text)
        return
      }
      socket.send(message)
    })
  })
  return state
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

test("a start Kanna carried out but never confirmed before a reload comes back unconfirmed, links the session it made and is never sent twice", async ({ browser }) => {
  const context = await browser.newContext({ viewport: { width: 1440, height: 900 } })
  const page = await context.newPage()
  const starts = await holdStartAnswers(page, true)
  await openProject(page, "alpha")
  await composer(page).fill("alpha start answered too late")
  await page.getByRole("button", { name: "Start and send" }).click()
  await expect.poll(() => starts.held.length).toBe(1)
  const chatId = JSON.parse(starts.held[0] ?? "{}").result?.chatId
  expect(typeof chatId).toBe("string")
  await page.reload()
  await expect(composer(page)).toHaveValue("alpha start answered too late")
  const notice = page.getByRole("status").filter({ hasText: "The page reloaded before Kanna confirmed this start." })
  await expect(notice).toContainText("may be it")
  await expect(page.getByRole("button", { name: "Start and send" })).toBeDisabled()
  await notice.getByRole("button", { name: "Open that session" }).click()
  await expect(page).toHaveURL(new RegExp(`/chat/${chatId}$`))
  await page.goBack()
  await expect(composer(page)).toHaveValue("alpha start answered too late")
  await notice.getByRole("button", { name: "Discard this copy" }).click()
  await expect(composer(page)).toHaveValue("")
  await page.reload()
  await expect(composer(page)).toHaveValue("")
  await expect(notice).toHaveCount(0)
  expect(starts.sendIds.size).toBe(1)
  await context.close()
})

test("a start that never reached Kanna before a reload comes back unconfirmed and is sent again only after the user keeps it as a new draft", async ({ browser }) => {
  const context = await browser.newContext({ viewport: { width: 1440, height: 900 } })
  const page = await context.newPage()
  const starts = await holdStartAnswers(page, false)
  await openProject(page, "beta")
  await composer(page).fill("beta start lost on the way")
  await page.getByRole("button", { name: "Start and send" }).click()
  await expect.poll(() => starts.held.length).toBe(1)
  await page.reload()
  await expect(composer(page)).toHaveValue("beta start lost on the way")
  const notice = page.getByRole("status").filter({ hasText: "The page reloaded before Kanna confirmed this start." })
  await expect(notice).toContainText("No new session has appeared in")
  await expect(notice.getByRole("button", { name: "Open that session" })).toHaveCount(0)
  const start = page.getByRole("button", { name: "Start and send" })
  await expect(start).toBeDisabled()
  await notice.getByRole("button", { name: "Keep as a new draft" }).click()
  await expect(notice).toHaveCount(0)
  starts.active = false
  await start.click()
  await expect(page).toHaveURL(/\/chat\/[^/]+$/)
  await page.goBack()
  await expect(composer(page)).toHaveValue("")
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
