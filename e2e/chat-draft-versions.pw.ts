import { chromium, test, expect, type Locator, type Page } from "@playwright/test"
import { bootKanna, type KannaBoot } from "#e2e/boot.ts"
import { fixtureAgentPrompts } from "#e2e/fixture-agent/index.ts"
import { fixtureSessions, seedWorkspace } from "#e2e/workspace-fixture.ts"
import { wsCommand } from "#e2e/ws-command.ts"

let boot: KannaBoot | undefined
const chatIds: string[] = []

test.beforeAll(async ({ browser }) => {
  boot = await bootKanna({ agent: "fixture", seed: async (home) => { await seedWorkspace(home, 0) } })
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

function composerOf(page: Page): Locator {
  return page.getByRole("textbox", { name: "Session input" })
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

async function savedInBrowser(page: Page, text: string) {
  await expect.poll(() => page.evaluate((needle) => Object.values(localStorage).some((value) => value.includes(needle)), text)).toBe(true)
}

async function storedCopies(page: Page, index: number, needle: string): Promise<number> {
  return await page.evaluate(({ chatId, text }) => {
    const parsed = JSON.parse(localStorage.getItem("chat-input-drafts") ?? "{}")
    const slots = parsed?.state?.drafts?.[chatId] ?? {}
    return Object.values(slots).filter((slot) => JSON.stringify(slot).includes(text)).length
  }, { chatId: chatIds[index] ?? "missing", text: needle })
}

async function rawStorage(page: Page): Promise<string> {
  return await page.evaluate(() => localStorage.getItem("chat-input-drafts") ?? "")
}

async function promptsSent(): Promise<string[]> {
  if (!boot) throw new Error("boot failed")
  return await fixtureAgentPrompts(boot.kannaHome)
}

async function holdStorageSync(page: Page) {
  await page.addInitScript(() => {
    window.addEventListener("storage", (event) => {
      if (Reflect.get(window, "__holdDraftSync") === true) event.stopImmediatePropagation()
    }, true)
  })
}

async function setStale(page: Page, stale: boolean) {
  await page.evaluate((hold) => {
    Reflect.set(window, "__holdDraftSync", hold)
    if (!hold) window.dispatchEvent(new StorageEvent("storage", { key: "chat-input-drafts" }))
  }, stale)
}

async function reloaded(page: Page) {
  await page.reload()
  await expect(composerOf(page)).toBeVisible()
  await page.waitForLoadState("networkidle")
}

for (const shape of ["with a file in the sending tab only", "identical in both tabs"] as const) {
  test(`regression: two tabs open before either typed keep the second tab's own "OK" when the first sends its "OK" ${shape}`, async ({ page, context }) => {
    const other = await context.newPage()
    await openChat(page, 1)
    await openChat(other, 1)
    if (shape === "with a file in the sending tab only") await attach(page, "ok-first.txt", "first notes")
    await typeInto(page, "OK")
    await typeInto(other, "OK")
    await savedInBrowser(page, "OK")
    await expect.poll(() => storedCopies(page, 1, "OK")).toBe(2)
    const before = (await promptsSent()).length
    await composerOf(page).press("Enter")
    await expect(page.getByText("Fixture agent reply: OK").first()).toBeVisible()
    await expect(composerOf(page)).toHaveText("")
    await expect(composerOf(other)).toHaveText("OK")
    await expect.poll(() => storedCopies(other, 1, "OK")).toBe(1)
    await reloaded(other)
    await expect(composerOf(other)).toHaveText("OK")
    await expect(chip(other, "ok-first.txt")).toHaveCount(0)
    expect(await storedCopies(other, 1, "OK")).toBe(1)
    expect((await promptsSent()).length).toBe(before + 1)
    await composerOf(other).fill("")
    await expect.poll(() => storedCopies(other, 1, "OK")).toBe(0)
    await other.close()
  })
}

test("regression: a draft and file a newer tab inherited and sent stay gone in an older tab that missed 32 more sends elsewhere, its later draft B is kept, and nothing is sent twice", async ({ page, context }) => {
  test.setTimeout(240_000)
  const text = "A: inherited and sent from the newer tab"
  await holdStorageSync(page)
  await openChat(page, 1)
  await attach(page, "a-inherited.txt", "inherited notes")
  await typeInto(page, text)
  await savedInBrowser(page, text)
  await setStale(page, true)
  const other = await context.newPage()
  await openChat(other, 1)
  await expect(composerOf(other)).toHaveText(text)
  await expect(chip(other, "a-inherited.txt")).toHaveCount(1)
  const before = (await promptsSent()).length
  await composerOf(other).press("Enter")
  await expect(other.getByText(`Fixture agent reply: ${text}`)).toBeVisible()
  await openChat(other, 0)
  for (let index = 0; index < 32; index += 1) {
    await typeInto(other, `other chat send ${index}`)
    await composerOf(other).press("Enter")
    await expect(composerOf(other)).toHaveText("")
  }
  await expect.poll(async () => (await promptsSent()).length, { timeout: 120_000 }).toBe(before + 33)
  await expect(composerOf(page)).toHaveText(text)
  await setStale(page, false)
  await expect(composerOf(page)).toHaveText("")
  await expect(chip(page, "a-inherited.txt")).toHaveCount(0)
  await expect.poll(() => storedCopies(page, 1, text)).toBe(0)
  expect(await rawStorage(page)).not.toContain(text)
  await reloaded(page)
  await expect(composerOf(page)).toHaveText("")
  await expect(otherDraft(page)).toHaveCount(0)
  await typeInto(page, "B: typed in the older tab afterwards")
  await savedInBrowser(page, "B: typed in the older tab afterwards")
  await reloaded(page)
  await expect(composerOf(page)).toHaveText("B: typed in the older tab afterwards")
  expect(await storedCopies(page, 1, text)).toBe(0)
  expect((await promptsSent()).filter((prompt) => prompt.includes(text)).length).toBe(1)
  await composerOf(page).fill("")
  await other.close()
})


interface HeldSends {
  contents: string[]
  hold: boolean
  held: Array<{ reject: (message: string) => void }>
}

async function routeSends(page: Page): Promise<HeldSends> {
  const log: HeldSends = { contents: [], hold: false, held: [] }
  await page.routeWebSocket(/\/ws$/, (socket) => {
    const server = socket.connectToServer()
    server.onMessage((message) => socket.send(message))
    socket.onMessage((message) => {
      const envelope = JSON.parse(typeof message === "string" ? message : message.toString())
      if (envelope.type === "command" && envelope.command?.type === "chat.send") {
        log.contents.push(String(envelope.command.content))
        if (log.hold) {
          log.held.push({ reject: (reason) => socket.send(JSON.stringify({ v: 1, type: "error", id: envelope.id, message: reason })) })
          return
        }
      }
      server.send(message)
    })
  })
  return log
}

function notSent(page: Page): Locator {
  return page.getByRole("group", { name: "Message not sent" })
}

for (const when of ["before the newest tab sends A", "after the send settled, before it reads it"] as const) {
  for (const outcome of ["acknowledged", "rejected late", "left unconfirmed and discarded"] as const) {
    test(`regression: with three tabs inheriting A+a in turn, the middle tab typing B+b ${when} keeps the oldest tab from writing A+a back once A was ${outcome}`, async ({ page, context }) => {
      test.setTimeout(120_000)
      const tag = `${when === "before the newest tab sends A" ? "early" : "late"} ${outcome}`
      const textA = `A chain ${tag}`
      const textB = `B chain ${tag}`
      await holdStorageSync(page)
      await openChat(page, 0)
      await typeInto(page, textA)
      await savedInBrowser(page, textA)
      await openChat(page, 1)
      await attach(page, "a-chain.txt", "chain notes")
      await typeInto(page, textA)
      await expect.poll(() => storedCopies(page, 1, textA)).toBe(1)
      await setStale(page, true)
      const middle = await context.newPage()
      await holdStorageSync(middle)
      await openChat(middle, 1)
      await expect(composerOf(middle)).toHaveText(textA)
      await expect(chip(middle, "a-chain.txt")).toHaveCount(1)
      await setStale(middle, true)
      const newest = await context.newPage()
      const sends = await routeSends(newest)
      await openChat(newest, 1)
      await expect(composerOf(newest)).toHaveText(textA)
      await expect(chip(newest, "a-chain.txt")).toHaveCount(1)
      const typeB = async () => {
        await chip(middle, "a-chain.txt").click()
        await expect(chip(middle, "a-chain.txt")).toHaveCount(0)
        await composerOf(middle).fill(textB)
        await attach(middle, "b-chain.txt", "middle notes")
        await expect.poll(() => storedCopies(middle, 1, textB)).toBe(1)
      }
      if (when === "before the newest tab sends A") await typeB()
      const before = (await promptsSent()).filter((prompt) => prompt.includes(textA)).length
      sends.hold = outcome !== "acknowledged"
      await composerOf(newest).press("Enter")
      if (outcome === "acknowledged") {
        await expect(newest.getByText(`Fixture agent reply: ${textA}`)).toBeVisible()
      } else {
        await expect.poll(() => sends.held.length).toBe(1)
        if (outcome === "rejected late") {
          sends.held[0]?.reject("send failed")
          await expect.poll(async () => (await composerOf(newest).textContent()) === textA || (await notSent(newest).count()) === 1).toBe(true)
        } else {
          sends.hold = false
          await reloaded(newest)
          await expect(notSent(newest)).toContainText("Not confirmed as sent")
          await notSent(newest).getByRole("button", { name: /^Discard/ }).click()
          await expect(notSent(newest)).toHaveCount(0)
        }
      }
      if (when === "after the send settled, before it reads it") await typeB()
      await expect(composerOf(page)).toHaveText(textA)
      await setStale(middle, false)
      await setStale(page, false)
      await expect(composerOf(page)).not.toHaveText(textA)
      await expect(chip(page, "a-chain.txt")).toHaveCount(0)
      await expect(composerOf(middle)).toHaveText(textB)
      await expect(chip(middle, "b-chain.txt")).toHaveCount(1)
      await expect(chip(middle, "a-chain.txt")).toHaveCount(0)
      const keptByNewest = outcome === "rejected late" ? 1 : 0
      await expect.poll(() => storedCopies(page, 1, textA)).toBeLessThanOrEqual(keptByNewest)
      if (outcome !== "rejected late") expect(await rawStorage(page)).not.toContain("a-chain.txt")
      for (const tab of [page, middle]) {
        await reloaded(tab)
        await expect(composerOf(tab)).not.toHaveText(textA)
        if (outcome === "rejected late") expect(await otherDraft(tab).filter({ hasText: textA }).count()).toBeLessThanOrEqual(keptByNewest)
        else await expect(otherDraft(tab).filter({ hasText: textA })).toHaveCount(0)
      }
      await expect(composerOf(middle)).toHaveText(textB)
      await expect(chip(middle, "b-chain.txt")).toHaveCount(1)
      expect(await storedCopies(page, 1, textB)).toBe(1)
      await page.waitForLoadState("networkidle")
      expect(sends.contents.filter((content) => content === textA)).toHaveLength(1)
      expect((await promptsSent()).filter((prompt) => prompt.includes(textA)).length - before).toBe(outcome === "acknowledged" ? 1 : 0)
      await openChat(page, 0)
      await expect(composerOf(page)).toHaveText(textA)
      expect(await storedCopies(page, 0, textA)).toBe(1)
      await newest.close()
      await middle.close()
    })
  }
}


for (const handOn of ["sent", "typed over"] as const) {
  test(`regression: eight short-lived tabs that each inherit the chat draft, have it ${handOn}, and close the tab before them keep the stored drafts the same size, while a tab open since the start gets back only a draft that was never sent`, async ({ context }) => {
    test.setTimeout(300_000)
    const textAt = (index: number) => `A-${index}: handed on ${handOn}`
    const stale = await context.newPage()
    await holdStorageSync(stale)
    await openChat(stale, 1)
    await typeInto(stale, textAt(0))
    await savedInBrowser(stale, textAt(0))
    await setStale(stale, true)
    let previous: Page | null = null
    const sizes: number[] = []
    for (let index = 1; index <= 8; index += 1) {
      const page = await context.newPage()
      await holdStorageSync(page)
      await openChat(page, 1)
      await expect(composerOf(page)).toHaveText(textAt(index - 1))
      if (previous !== null) await setStale(previous, true)
      if (handOn === "sent") {
        await composerOf(page).press("Enter")
        await expect(page.getByText(`Fixture agent reply: ${textAt(index - 1)}`).first()).toBeVisible()
        await expect(composerOf(page)).toHaveText("")
      } else await composerOf(page).fill("")
      await typeInto(page, textAt(index))
      await savedInBrowser(page, textAt(index))
      await expect.poll(async () => (await rawStorage(page)).includes(textAt(index - 1))).toBe(false)
      sizes.push((await rawStorage(page)).length)
      if (previous !== null) await previous.close()
      previous = page
    }
    expect(sizes.slice(2)).toEqual(sizes.slice(2).map(() => sizes[2]))
    const raw = previous === null ? "" : await rawStorage(previous)
    expect(raw).not.toContain("consumedDrafts")
    await setStale(stale, false)
    if (handOn === "sent") {
      await expect(composerOf(stale)).toHaveText("")
      await expect.poll(async () => (await rawStorage(stale)).includes(textAt(0))).toBe(false)
      await reloaded(stale)
      await expect(composerOf(stale)).not.toHaveText(textAt(0))
      expect((await promptsSent()).filter((prompt) => prompt.includes(textAt(0))).length).toBe(1)
    } else {
      await expect(composerOf(stale)).toHaveText(textAt(0))
      await expect.poll(() => storedCopies(stale, 1, textAt(0))).toBe(1)
    }
    for (const page of [previous, stale]) {
      if (page === null) continue
      await composerOf(page).fill("")
      await page.close()
    }
  })
}

for (const profile of ["with Web Locks", "on a secure page without Web Locks"] as const) {
  test(`regression: eight tabs that open a chat, show its draft untouched and close keep the stored drafts the same size ${profile}, while the tab that wrote the draft keeps it`, async ({ context }) => {
    test.setTimeout(300_000)
    if (profile !== "with Web Locks") {
      await context.addInitScript(() => {
        Object.defineProperty(Navigator.prototype, "locks", { get: () => undefined, configurable: true })
      })
    }
    const textA = `A: left open ${profile}`
    const writer = await context.newPage()
    await openChat(writer, 1)
    expect(await writer.evaluate(() => ({ secure: isSecureContext, locks: navigator.locks !== undefined }))).toEqual({ secure: true, locks: profile === "with Web Locks" })
    await typeInto(writer, textA)
    await savedInBrowser(writer, textA)
    let firstSize = 0
    for (let index = 1; index <= 8; index += 1) {
      const page = await context.newPage()
      await openChat(page, 1)
      await expect(composerOf(page)).toHaveText(textA)
      if (index === 1) {
        await expect.poll(async () => (await rawStorage(page)).length).toBeGreaterThan((await rawStorage(writer)).length - 1)
        firstSize = (await rawStorage(page)).length
      } else await expect.poll(async () => (await rawStorage(page)).length).toBe(firstSize)
      await page.close()
    }
    await expect(composerOf(writer)).toHaveText(textA)
    await reloaded(writer)
    await expect(composerOf(writer)).toHaveText(textA)
    expect(await storedCopies(writer, 1, textA)).toBe(1)
    await composerOf(writer).fill("")
    await writer.close()
  })
}

function blockMainThread(page: Page, ms: number): Promise<void> {
  return page.evaluate((duration) => {
    const end = Date.now() + duration
    while (Date.now() < end) continue
  }, ms)
}

async function holderCount(page: Page, index: number): Promise<number> {
  return await page.evaluate((chatId) => {
    const parsed = JSON.parse(localStorage.getItem("chat-input-drafts") ?? "{}")
    return Object.keys(parsed?.state?.inheritedDrafts?.[chatId] ?? {}).length
  }, chatIds[index] ?? "missing")
}

for (const profile of ["with Web Locks", "on a secure page without Web Locks"] as const) {
  for (const handOn of ["sent", "typed over"] as const) {
    const keepsA = handOn === "typed over"
    test(`regression: a tab blocked for 20 seconds while a newer tab inherits its draft A and checks which tabs are open ${profile} is never taken for closed: it keeps its other chat's draft B, ${keepsA ? "gets back the A it never sent exactly once and sends it once" : "never gets back the A the newer tab sent"}, and never erases the newer tab's draft C`, async ({ context }) => {
      test.setTimeout(180_000)
      if (profile !== "with Web Locks") {
        await context.addInitScript(() => {
          Object.defineProperty(Navigator.prototype, "locks", { get: () => undefined, configurable: true })
        })
      }
      const textA = `A: written before it stopped responding, ${handOn} ${profile}`
      const textB = `B: the other chat's draft, ${handOn} ${profile}`
      const textC = `C: written in the newer tab, ${handOn} ${profile}`
      const stuck = await context.newPage()
      await openChat(stuck, 0)
      await typeInto(stuck, textB)
      await savedInBrowser(stuck, textB)
      await openChat(stuck, 1)
      await typeInto(stuck, textA)
      await savedInBrowser(stuck, textA)
      expect(await stuck.evaluate(() => navigator.locks !== undefined)).toBe(profile === "with Web Locks")
      const unresponsive = blockMainThread(stuck, 20_000)
      const newer = await context.newPage()
      await openChat(newer, 1)
      await expect(composerOf(newer)).toHaveText(textA)
      await expect.poll(() => holderCount(newer, 1)).toBe(1)
      await expect.poll(() => holderCount(newer, 0)).toBe(1)
      const before = (await promptsSent()).length
      if (handOn === "sent") {
        await composerOf(newer).press("Enter")
        await expect(newer.getByText(`Fixture agent reply: ${textA}`).first()).toBeVisible()
        await expect(composerOf(newer)).toHaveText("")
      } else await composerOf(newer).fill("")
      await typeInto(newer, textC)
      await savedInBrowser(newer, textC)
      await unresponsive
      await expect(composerOf(stuck)).toHaveText(keepsA ? textA : "")
      await expect(otherDraft(stuck)).toContainText(textC)
      await expect.poll(() => storedCopies(newer, 1, textC)).toBe(1)
      await expect.poll(() => storedCopies(newer, 1, textA)).toBe(keepsA ? 1 : 0)
      await expect(composerOf(newer)).toHaveText(textC)
      expect(await storedCopies(newer, 0, textB)).toBe(1)
      expect((await promptsSent()).length).toBe(before + (handOn === "sent" ? 1 : 0))
      if (keepsA) {
        await composerOf(stuck).press("Enter")
        await expect(stuck.getByText(`Fixture agent reply: ${textA}`).first()).toBeVisible()
        await expect(composerOf(stuck)).toHaveText("")
        await expect.poll(async () => (await rawStorage(newer)).includes(textA)).toBe(false)
        await expect(otherDraft(newer).filter({ hasText: textA })).toHaveCount(0)
        await expect(composerOf(newer)).toHaveText(textC)
      }
      expect((await promptsSent()).filter((prompt) => prompt.includes(textA)).length).toBe(1)
      expect((await promptsSent()).length).toBe(before + 1)
      const later = await context.newPage()
      await openChat(later, 0)
      await expect(composerOf(later)).toHaveText(textB)
      await composerOf(later).fill("")
      for (const page of [newer, stuck]) {
        await composerOf(page).fill("")
        await page.close()
      }
      await later.close()
    })
  }
}

test("regression: on a secure page without Web Locks, a tab that leaves a chat by a full navigation and comes back with Back, from the back/forward cache or by a fresh load, shows its unsent draft exactly once, keeps one stored copy, and the stored drafts keep their size over five round trips", async () => {
  test.setTimeout(240_000)
  if (!boot) throw new Error("boot failed")
  const browser = await chromium.launch({ ignoreDefaultArgs: ["--disable-back-forward-cache"] })
  try {
    const context = await browser.newContext({ viewport: { width: 1280, height: 800 } })
    await context.addInitScript(() => {
      Object.defineProperty(Navigator.prototype, "locks", { get: () => undefined, configurable: true })
      window.addEventListener("pageshow", (event) => { if (event.persisted) sessionStorage.setItem("restored-from-bfcache", String(Number(sessionStorage.getItem("restored-from-bfcache") ?? "0") + 1)) })
    })
    const page = await context.newPage()
    const textA = "A: typed before leaving and coming back"
    await openChat(page, 1)
    expect(await page.evaluate(() => navigator.locks === undefined)).toBe(true)
    await typeInto(page, textA)
    await savedInBrowser(page, textA)
    const sizes: number[] = []
    for (let round = 0; round < 5; round += 1) {
      await page.goto(`${boot.baseUrl}/chat/${chatIds[0]}`)
      await expect(composerOf(page)).toBeVisible()
      await page.goBack()
      await expect(composerOf(page)).toHaveText(textA)
      await expect(otherDraft(page)).toHaveCount(0)
      await expect.poll(() => storedCopies(page, 1, textA)).toBe(1)
      sizes.push((await rawStorage(page)).length)
    }
    expect(sizes).toEqual(sizes.map(() => sizes[0]))
    const restored = Number(await page.evaluate(() => sessionStorage.getItem("restored-from-bfcache") ?? "0"))
    test.info().annotations.push({ type: "back/forward cache restores", description: String(restored) })
    await page.reload()
    await expect(composerOf(page)).toHaveText(textA)
    await expect.poll(() => storedCopies(page, 1, textA)).toBe(1)
    await composerOf(page).fill("")
    await context.close()
  } finally {
    await browser.close()
  }
})
