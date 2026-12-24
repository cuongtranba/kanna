import { test, expect, type CDPSession, type Page } from "@playwright/test"
import { bootKanna, type KannaBoot } from "#e2e/boot.ts"
import { fixtureAgentProgressTicks, STREAM_MARK } from "#e2e/fixture-agent/index.ts"
import { LONG_SESSION_ID, seedLongSession } from "#e2e/perf/long-session-fixture.ts"

const PHONE = { width: 390, height: 844 }
const SCROLLER = "[data-transcript-scroller]"
const JUMP = "Scroll to latest message"

let boot: KannaBoot | undefined
let chatId: string | undefined

test.use({ viewport: PHONE, isMobile: true, hasTouch: true, deviceScaleFactor: 2 })

test.beforeAll(async () => {
  boot = await bootKanna({ agent: "fixture", seed: (home) => seedLongSession(home, 60) })
})

test.afterAll(async () => {
  await boot?.stop()
})

async function command(page: Page, id: string, body: object): Promise<string> {
  return await page.evaluate(async ({ id, body }) => await new Promise<string>((resolve, reject) => {
    const socket = new WebSocket(`${location.origin.replace(/^http/, "ws")}/ws`)
    socket.onerror = () => reject(new Error("socket failed"))
    socket.onopen = () => socket.send(JSON.stringify({ v: 1, type: "command", id, command: body }))
    socket.onmessage = (event) => {
      const envelope = JSON.parse(String(event.data))
      if (envelope.id !== id) return
      socket.close()
      resolve(JSON.stringify(envelope))
    }
  }), { id, body })
}

async function importChat(page: Page): Promise<string> {
  if (!boot) throw new Error("boot failed")
  await page.goto(boot.baseUrl)
  await page.waitForSelector("[data-sidebar]", { state: "attached" })
  const imported = JSON.parse(await command(page, "import", { type: "sessions.importClaudeSession", sessionIds: [LONG_SESSION_ID] }))
  const id = imported.result?.results?.[0]?.chatId
  if (typeof id !== "string") throw new Error(`import failed: ${JSON.stringify(imported)}`)
  return id
}

async function openStreamingChat(page: Page, cpuThrottle = 1): Promise<CDPSession> {
  if (!boot) throw new Error("boot failed")
  const home = boot.kannaHome
  chatId ??= await importChat(page)
  await page.goto(`${boot.baseUrl}/chat/${chatId}`)
  await page.waitForFunction((selector) => {
    const el = document.querySelector(selector)
    return !!el && el.scrollHeight > el.clientHeight * 2
  }, SCROLLER)
  const cdp = await page.context().newCDPSession(page)
  await cdp.send("Emulation.setCPUThrottlingRate", { rate: cpuThrottle })
  const started = await fixtureAgentProgressTicks(home)
  await command(page, "send", { type: "chat.send", chatId, content: `${STREAM_MARK} Stream a long answer`, provider: "claude" })
  await expect.poll(() => fixtureAgentProgressTicks(home), { timeout: 60_000 }).toBeGreaterThan(started + 2)
  await page.waitForTimeout(1_500)
  return cdp
}

async function distanceFromEnd(page: Page): Promise<number> {
  return await page.evaluate((selector) => {
    const el = document.querySelector(selector)
    return el ? el.scrollHeight - el.clientHeight - el.scrollTop : -1
  }, SCROLLER)
}

test("streaming output never moves the text a reader has scrolled up to", async ({ page }) => {
  test.fail(process.platform === "linux", "known bug on Linux: the text being read moves while the agent streams")
  const cdp = await openStreamingChat(page)
  await cdp.send("Input.synthesizeScrollGesture", { x: PHONE.width / 2, y: 460, yDistance: 900, speed: 2_000, gestureSourceType: "touch" })
  await page.waitForTimeout(600)

  const before = await page.evaluate((selector) => {
    const scroller = document.querySelector(selector)
    if (!scroller) return null
    const box = scroller.getBoundingClientRect()
    const el = document.elementFromPoint(box.left + box.width / 2, box.top + box.height * 0.4)
    if (!el || el === scroller) return null
    el.setAttribute("data-e2e-anchor", "")
    return el.getBoundingClientRect().top
  }, SCROLLER)
  expect(before).not.toBeNull()

  await page.waitForTimeout(3_000)
  const after = await page.locator("[data-e2e-anchor]").evaluate((el) => el.getBoundingClientRect().top)

  expect(Math.abs(after - (before ?? 0))).toBeLessThanOrEqual(1)
  await expect(page.getByRole("button", { name: JUMP })).toBeVisible()
})

test("streaming at the bottom keeps following without offering a jump to latest", async ({ page }) => {
  await openStreamingChat(page, 6)
  await page.evaluate((selector) => {
    const el = document.querySelector(selector)
    if (el) el.scrollTop = el.scrollHeight
  }, SCROLLER)
  await page.waitForTimeout(500)

  const jumpShown = await page.evaluate(async (label) => await new Promise<boolean>((resolve) => {
    const until = performance.now() + 3_000
    const tick = () => {
      const jump = document.querySelector(`button[aria-label="${label}"]`)
      if (jump && jump.getClientRects().length > 0) return resolve(true)
      if (performance.now() > until) return resolve(false)
      requestAnimationFrame(tick)
    }
    requestAnimationFrame(tick)
  }), JUMP)

  expect(jumpShown).toBe(false)
  await expect.poll(() => distanceFromEnd(page), { timeout: 30_000 }).toBeLessThanOrEqual(4)
})

test("regression: at the end of a long transcript a touch scroll reveals the full 32px clearance under the docked composer instead of the clearance collapsing, and the composer stays in view", async ({ page }) => {
  test.fail(process.platform === "linux", "known bug on Linux: the 32px clearance under the composer is not revealed")
  if (!boot) throw new Error("boot failed")
  chatId ??= await importChat(page)
  await page.goto(`${boot.baseUrl}/chat/${chatId}`)
  const input = page.getByRole("textbox", { name: "Chat input" })
  await expect(input).toBeVisible()
  await page.waitForFunction((selector) => {
    const el = document.querySelector(selector)
    return !!el && el.scrollHeight > el.clientHeight * 2
  }, SCROLLER)
  await page.evaluate((selector) => {
    const el = document.querySelector(selector)
    if (el) el.scrollTop = el.scrollHeight
  }, SCROLLER)
  await expect.poll(() => distanceFromEnd(page)).toBeLessThanOrEqual(1)
  const inputBottom = async () => (await input.boundingBox())?.y ?? Number.NaN
  const docked = await inputBottom()

  const cdp = await page.context().newCDPSession(page)
  await cdp.send("Input.synthesizeScrollGesture", { x: PHONE.width / 2, y: 420, yDistance: -400, speed: 2_000, gestureSourceType: "touch" })

  await expect.poll(inputBottom).toBeCloseTo(docked - 32, 0)
  const box = await input.boundingBox()
  expect((box?.y ?? Number.POSITIVE_INFINITY) + (box?.height ?? 0)).toBeLessThanOrEqual(PHONE.height)
  await expect.poll(() => distanceFromEnd(page)).toBeLessThanOrEqual(1)
})
