import { join } from "node:path"
import { setTimeout as delay } from "node:timers/promises"
import { chromium, type Page, type WebSocketRoute } from "@playwright/test"
import { bootKanna, type KannaBoot } from "#e2e/boot.ts"
import { HOLD_MARK } from "#e2e/fixture-agent/index.ts"
import { LONG_SESSION_ID, seedLongSession } from "#e2e/perf/long-session-fixture.ts"
import { commitCount, installRenderProbe } from "#e2e/react-render-probe.ts"
import { wsCommand } from "#e2e/ws-command.ts"
import { LIVE_BLOCK_SEND_INTERVAL_MS } from "#server/live-block-throttle.ts"
import { summarizeFrames } from "#e2e/research/gpu-rendering/core/stats.ts"
import { createReplay } from "#e2e/research/gpu-rendering/core/replay.ts"
import { streamMarkdown, type StreamKind } from "#e2e/research/gpu-rendering/core/workload.ts"
import { HASTY, openHostProbe } from "#e2e/research/gpu-rendering/run/host.ts"
import { traceWhile, usedHeapMb } from "#e2e/research/gpu-rendering/run/tracing.ts"

const OUT = join(import.meta.dirname, "..", "results")
const SCROLLER = "[data-transcript-scroller]"
const ENTRIES = Number(process.argv[2] ?? 10_000)
const REPEATS = Number(process.argv[3] ?? 5)
const POSITION = process.argv[4] ?? "2600,100"
const REFRESH_MS = Number(process.argv[5] ?? 1000 / 120)
const TURNS = ENTRIES / 5
const TYPED = "the quick brown fox jumps over the lazy dog"
const PORT_WAIT_MS = 1_200_000

interface ChatFeed {
  live(chatId: string, text: string | null): void
}

async function bootWhenFree(): Promise<KannaBoot> {
  const deadline = Date.now() + PORT_WAIT_MS
  for (;;) {
    try {
      return await bootKanna({ agent: "fixture", seed: (home) => seedLongSession(home, TURNS) })
    } catch (error) {
      if (!String(error).includes("already in use") || Date.now() > deadline) throw error
      await delay(10_000)
    }
  }
}

async function tapChatFeed(page: Page): Promise<ChatFeed> {
  const subscriptions = new Map<string, { id: string; socket: WebSocketRoute }>()
  await page.routeWebSocket(/\/ws$/, (route) => {
    const server = route.connectToServer()
    route.onMessage((message) => {
      const envelope = JSON.parse(String(message))
      if (envelope.type === "subscribe" && envelope.topic?.type === "chat") subscriptions.set(envelope.topic.chatId, { id: envelope.id, socket: route })
      server.send(message)
    })
    server.onMessage((message) => route.send(message))
  })
  return {
    live(chatId, text) {
      const subscription = subscriptions.get(chatId)
      if (!subscription) throw new Error("the page has not subscribed to the chat")
      subscription.socket.send(JSON.stringify({ v: 1, type: "event", id: subscription.id, event: { type: "chat.live", chatId, block: text === null ? null : { kind: "text", text } } }))
    },
  }
}

async function streamInto(feed: ChatFeed, chatId: string, kind: StreamKind, seed: number, durationMs: number): Promise<void> {
  const replay = createReplay(streamMarkdown(kind, 6_000, seed), 100)
  const startedAt = performance.now()
  while (performance.now() - startedAt < durationMs) {
    const text = replay.textAt(performance.now() - startedAt)
    if (text !== "") feed.live(chatId, text)
    await delay(LIVE_BLOCK_SEND_INTERVAL_MS)
  }
}

const boot = await bootWhenFree()
const host = openHostProbe()
const browser = await chromium.launch({ channel: "chrome", headless: false, args: ["--enable-gpu-rasterization", "--disable-backgrounding-occluded-windows", "--disable-renderer-backgrounding", `--window-position=${POSITION}`] })
try {
  const context = await browser.newContext({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: 2, colorScheme: "light" })
  const page = await context.newPage()
  await page.addInitScript(() => {
    if (location.pathname.startsWith("/chat/")) performance.mark("lab:start")
    const inputToPaint: number[] = []
    Object.assign(window, { inputToPaint })
    addEventListener("keydown", ({ timeStamp }) => requestAnimationFrame(() => {
      const { port1, port2 } = new MessageChannel()
      port1.onmessage = () => { inputToPaint.push(performance.now() - timeStamp) }
      port2.postMessage(null)
    }), { capture: true })
  })
  await installRenderProbe(page)
  const feed = await tapChatFeed(page)
  await page.goto(boot.baseUrl)
  await page.waitForSelector("[data-sidebar]", { state: "attached", timeout: 60_000 })
  const imported = JSON.parse(await wsCommand(page, "import", { type: "sessions.importClaudeSession", sessionIds: [LONG_SESSION_ID] }))
  const chatId: string = imported.result.results[0].chatId
  const results: object[] = []

  const measure = async (scenario: string, repeat: number, act: () => Promise<void>) => {
    if (scenario === "open" || scenario === "wheel-history") await host.waitForQuiet(HASTY)
    const readHost = host.watch()
    const commitsBefore = scenario === "open" ? 0 : await commitCount(page)
    const { summary } = await traceWhile(browser, async () => {
      if (scenario !== "open") await page.evaluate(() => performance.mark("lab:start"))
      await act()
      await page.evaluate(() => performance.mark("lab:end"))
    }, repeat === 0 ? join(OUT, "traces", `app-${scenario}.json.gz`) : undefined)
    const { frameIntervals, frameCpu, ...rest } = summary
    results.push({ scenario, repeat, ...readHost(), commits: (await commitCount(page)) - commitsBefore, heapMb: await usedHeapMb(page), inputToPaint: await page.evaluate(() => [...window.inputToPaint]), rows: await page.locator("[data-transcript-row-id]").count(), intervals: summarizeFrames(frameIntervals, REFRESH_MS), cpu: summarizeFrames(frameCpu, REFRESH_MS), ...rest })
    console.log(JSON.stringify(results.at(-1)))
  }

  for (let repeat = 0; repeat < REPEATS; repeat += 1) {
    await page.goto(`${boot.baseUrl}/`)
    await page.waitForSelector("[data-sidebar]", { state: "attached" })
    await measure("open", repeat, async () => {
      await page.goto(`${boot.baseUrl}/chat/${chatId}`)
      await page.waitForFunction((selector) => {
        const scroller = document.querySelector(selector)
        return scroller !== null && scroller.scrollHeight > scroller.clientHeight * 2
      }, SCROLLER).catch(async (error: Error) => {
        await page.screenshot({ path: "/tmp/app-baseline.png" })
        throw new Error(`${error.message} at ${page.url()}: ${(await page.locator("body").innerText()).slice(0, 600)}`)
      })
      await page.waitForTimeout(1_500)
    })
    await page.waitForTimeout(1_000)
    await measure("idle", repeat, () => page.waitForTimeout(3_000))
    await page.mouse.move(720, 450)
    await measure("wheel-history", repeat, async () => {
      for (let step = 0; step < 120; step += 1) {
        await page.mouse.wheel(0, -400)
        await page.waitForTimeout(30)
      }
    })
    await page.evaluate((selector) => {
      const scroller = document.querySelector(selector)
      if (scroller) scroller.scrollTop = scroller.scrollHeight
    }, SCROLLER)
    await wsCommand(page, `hold-${repeat}`, { type: "chat.send", chatId, content: `${HOLD_MARK} hold the turn open ${repeat}` })
    await page.getByRole("button", { name: /stop/i }).first().waitFor({ timeout: 30_000 })
    for (const kind of ["mixed", "code"] as const) {
      const warmed = streamInto(feed, chatId, kind, repeat + 1, 8_000)
      await page.waitForTimeout(2_000)
      await measure(`stream-${kind}`, repeat, () => page.waitForTimeout(5_000))
      await warmed
      feed.live(chatId, null)
    }
    const composer = page.getByRole("textbox", { name: "Chat input" })
    await composer.click()
    for (const scenario of ["type-while-streaming", "type-while-idle"] as const) {
      const streamed = scenario === "type-while-streaming" ? streamInto(feed, chatId, "code", repeat + 1, 8_000) : Promise.resolve()
      await page.waitForTimeout(2_000)
      await page.evaluate(() => { window.inputToPaint.length = 0 })
      await measure(scenario, repeat, async () => { await page.keyboard.type(TYPED, { delay: 100 }) })
      if (!(await composer.innerText()).includes(TYPED)) throw new Error("the composer does not hold what was typed")
      await page.keyboard.press("ControlOrMeta+a")
      await page.keyboard.press("Backspace")
      await streamed
      feed.live(chatId, null)
    }
    await wsCommand(page, `cancel-${repeat}`, { type: "chat.cancel", chatId })
    await page.waitForTimeout(1_000)
  }
  await Bun.write(join(OUT, "app-baseline.json"), JSON.stringify({ entries: ENTRIES, refreshMs: REFRESH_MS, chrome: browser.version(), viewport: "1440x900@2", results }, null, 1))
} finally {
  host.close()
  await browser.close()
  await boot.stop()
}

declare global {
  interface Window {
    inputToPaint: number[]
  }
}