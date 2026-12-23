import { test, expect, type Browser, type BrowserContext, type Page } from "@playwright/test"
import { bootKanna, type KannaBoot } from "#e2e/boot.ts"
import { fixtureSessions, seedWorkspace } from "#e2e/workspace-fixture.ts"
import { wsCommand } from "#e2e/ws-command.ts"

const LOCK_PHRASE = "kanna-e2e-lock"
const TITLE = "Review sidebar layout for the session rail"

let boot: KannaBoot | undefined
let chatId = ""
let ownerState: Awaited<ReturnType<BrowserContext["storageState"]>> | undefined

async function unlock(page: Page) {
  await expect(page.getByText("Enter your password to continue.")).toBeVisible()
  await page.locator("#kanna-password").fill(LOCK_PHRASE)
  await page.getByRole("button", { name: "Unlock" }).click()
  await page.waitForSelector("[data-sidebar]", { state: "attached" })
}

async function ownerPage(browser: Browser): Promise<Page> {
  if (!boot) throw new Error("boot failed")
  const context = await browser.newContext(ownerState ? { storageState: ownerState } : {})
  const page = await context.newPage()
  await page.goto(boot.baseUrl)
  if (ownerState) await page.waitForSelector("[data-sidebar]", { state: "attached" })
  else await unlock(page)
  return page
}

async function mintShare(page: Page): Promise<string> {
  const minted = JSON.parse(await wsCommand(page, "mint", { type: "share.mint", payload: { chatId } }))
  const tokenId = minted.result?.data?.summary?.tokenId
  if (typeof tokenId !== "string") throw new Error(`mint failed: ${JSON.stringify(minted)}`)
  return tokenId
}

test.beforeAll(async ({ browser }) => {
  boot = await bootKanna({ seed: async (home) => { await seedWorkspace(home, 0) }, args: ["--password", LOCK_PHRASE] })
  const page = await ownerPage(browser)
  const session = fixtureSessions(0).find((candidate) => candidate.title === TITLE)
  if (!session) throw new Error("fixture session missing")
  const imported = JSON.parse(await wsCommand(page, "import", { type: "sessions.importClaudeSession", sessionIds: [session.id] }))
  chatId = imported.result?.results?.[0]?.chatId ?? ""
  if (!chatId) throw new Error(`import failed: ${JSON.stringify(imported)}`)
  ownerState = await page.context().storageState()
  await page.context().close()
})

test.afterAll(async () => {
  await boot?.stop()
})

test("a share link opens a read-only transcript with no app controls, and the locked app stays locked for that visitor", async ({ browser }) => {
  if (!boot) throw new Error("boot failed")
  const owner = await ownerPage(browser)
  const token = await mintShare(owner)
  const visitor = await (await browser.newContext()).newPage()
  const sockets: string[] = []
  visitor.on("websocket", (socket) => sockets.push(socket.url()))
  await visitor.goto(`${boot.baseUrl}/share/${token}`)
  await expect(visitor.getByRole("heading", { level: 1 })).toHaveText(TITLE)
  await expect(visitor.getByText(/^Read-only/)).toBeVisible()
  await expect(visitor.getByText(`Fixture reply for: ${TITLE}`)).toBeVisible()
  await expect(visitor.locator("[data-sidebar]")).toHaveCount(0)
  await expect(visitor.locator("[contenteditable='true'], textarea, input")).toHaveCount(0)
  await expect(visitor.getByRole("link")).toHaveCount(0)
  await expect(visitor.getByRole("button", { name: /New session|Create empty session|Settings|Search/ })).toHaveCount(0)
  expect(sockets).toEqual([])

  await visitor.goto(`${boot.baseUrl}/chat/${chatId}`)
  await expect(visitor.getByText("Enter your password to continue.")).toBeVisible()
  await expect(visitor.getByText(`Fixture reply for: ${TITLE}`)).toHaveCount(0)
  const status = await visitor.evaluate(async () => (await fetch("/auth/status")).text())
  expect(status).toContain("false")
  await owner.context().close()
  await visitor.context().close()
})

test("after a page reload the owner still sees the chat's live share link in Public link and can revoke it there", async ({ browser }) => {
  if (!boot) throw new Error("boot failed")
  const owner = await ownerPage(browser)
  await owner.goto(`${boot.baseUrl}/chat/${chatId}`)
  const publicLink = owner.getByRole("button", { name: "Public link" })
  await publicLink.click()
  const links = owner.locator("code").filter({ hasText: "/share/" })
  const before = await links.count()
  await owner.getByRole("button", { name: "Create share link" }).click()
  await expect(links).toHaveCount(before + 1)
  const url = await links.last().innerText()

  await owner.reload()
  await publicLink.click()
  const row = owner.getByRole("listitem").filter({ hasText: url })
  await expect(row).toBeVisible()
  await row.getByRole("button", { name: "Revoke" }).click()
  await expect(row).toHaveCount(0)

  const visitor = await (await browser.newContext()).newPage()
  await visitor.goto(url)
  await expect(visitor.getByRole("heading", { level: 1 })).toHaveText("Share revoked")
  await owner.context().close()
  await visitor.context().close()
})

test("revoking a share replaces an open share page's transcript as soon as the visitor returns to it, and the link stays revoked", async ({ browser }) => {
  if (!boot) throw new Error("boot failed")
  const owner = await ownerPage(browser)
  const token = await mintShare(owner)
  const visitor = await (await browser.newContext()).newPage()
  await visitor.goto(`${boot.baseUrl}/share/${token}`)
  await expect(visitor.getByText(`Fixture reply for: ${TITLE}`)).toBeVisible()
  const revoked = JSON.parse(await wsCommand(owner, "revoke", { type: "share.revoke", payload: { tokenId: token } }))
  expect(revoked.result?.ok).toBe(true)
  await visitor.evaluate(() => document.dispatchEvent(new Event("visibilitychange", { bubbles: true })))
  await expect(visitor.getByRole("heading", { level: 1 })).toHaveText("Share revoked")
  await expect(visitor.getByText(`Fixture reply for: ${TITLE}`)).toHaveCount(0)
  await visitor.reload()
  await expect(visitor.getByRole("heading", { level: 1 })).toHaveText("Share revoked")
  await expect(visitor.getByText(`Fixture reply for: ${TITLE}`)).toHaveCount(0)
  await owner.context().close()
  await visitor.context().close()
})

test("a revoked share revisited in the same tab through history never shows its cached transcript, even without a focus or visibility event", async ({ browser }) => {
  if (!boot) throw new Error("boot failed")
  const owner = await ownerPage(browser)
  const token = await mintShare(owner)
  const visitor = await (await browser.newContext()).newPage()
  const stale = `Fixture reply for: ${TITLE}`
  await visitor.goto(`${boot.baseUrl}/share/${token}`)
  await expect(visitor.getByText(stale)).toBeVisible()
  await visitor.evaluate(() => {
    window.history.pushState({}, "", "/share/no-such-share")
    window.dispatchEvent(new PopStateEvent("popstate"))
  })
  await expect(visitor.getByText(stale)).toHaveCount(0)
  const revoked = JSON.parse(await wsCommand(owner, "revoke", { type: "share.revoke", payload: { tokenId: token } }))
  expect(revoked.result?.ok).toBe(true)

  await visitor.evaluate((text) => {
    const seen = { stale: false }
    Object.assign(window, { staleSeen: seen })
    new MutationObserver(() => {
      if (document.body.textContent?.includes(text)) seen.stale = true
    }).observe(document.body, { subtree: true, childList: true, characterData: true })
  }, stale)
  await visitor.goBack()
  await expect(visitor).toHaveURL(new RegExp(`/share/${token}$`))
  await expect(visitor.getByRole("heading", { level: 1 })).toHaveText("Share revoked")
  await expect(visitor.getByText(stale)).toHaveCount(0)
  expect(await visitor.evaluate(() => Reflect.get(window, "staleSeen"))).toEqual({ stale: false })
  await owner.context().close()
  await visitor.context().close()
})
