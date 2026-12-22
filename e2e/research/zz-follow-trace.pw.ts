import { test, expect, type Page } from "@playwright/test"
import { appendFile, mkdir } from "node:fs/promises"
import { join } from "node:path"
import { bootKanna, type KannaBoot } from "../boot"
import { seedWorkspace } from "../workspace-fixture"
import { wsCommand } from "../ws-command"
import { seedVariableSession } from "./seed"

const VARIANT = process.env.R14ZL_VARIANT ?? "unknown"
const OUT = process.env.R14ZL_OUT ?? "/tmp/r14zl/follow-trace"
const ROUNDS = Number(process.env.R14ZL_ROUNDS ?? "12")
const HEIGHT = Number(process.env.R14ZL_HEIGHT ?? "900")
const STREAM_SESSION = "5e5510aa-0000-4000-8000-00000000c002"
const TURNS = 700

let boot: KannaBoot | undefined
let chatId = ""

test.beforeAll(async ({ browser }) => {
  boot = await bootKanna({
    seed: async (home) => {
      await seedWorkspace(home, 0)
      await seedVariableSession(home, STREAM_SESSION, TURNS, "Question 1 about the streaming rail")
    },
    agent: "fixture",
  })
  const page = await browser.newPage()
  await page.goto(boot.baseUrl)
  await page.waitForSelector("[data-sidebar]", { state: "attached" })
  const imported = JSON.parse(await wsCommand(page, "import", { type: "sessions.importClaudeSession", sessionIds: [STREAM_SESSION] }))
  chatId = imported.result?.results?.[0]?.chatId ?? ""
  await page.close()
  if (chatId === "") throw new Error("import failed")
  await mkdir(OUT, { recursive: true })
})

test.afterAll(async () => {
  await boot?.stop()
})

async function installTrace(page: Page) {
  await page.addInitScript(() => {
    const events: object[] = []
    Reflect.set(window, "__follow", events)
    const top = Object.getOwnPropertyDescriptor(Element.prototype, "scrollTop")
    if (!top?.get || !top.set) return
    const read = top.get
    const put = top.set
    const scroller = () => document.querySelector("[data-transcript-scroller]")
    const note = (kind: string, more: object = {}) => {
      const el = scroller()
      if (!el) return
      const st = Number(read.call(el))
      events.push({ t: Math.round(performance.now() * 100) / 100, kind, st, sh: el.scrollHeight, ch: el.clientHeight, dist: el.scrollHeight - el.clientHeight - st, rows: el.querySelectorAll("[data-transcript-row-id]").length, last: [...el.querySelectorAll("[data-transcript-row-id]")].at(-1)?.getAttribute("data-transcript-row-id")?.slice(-18), foot: el.firstElementChild?.lastElementChild?.getBoundingClientRect().height, ...more })
    }
    Reflect.set(window, "__note", note)
    Object.defineProperty(Element.prototype, "scrollTop", {
      ...top,
      set(value) {
        if (this !== scroller()) { put.call(this, value); return }
        const before = Number(read.call(this))
        put.call(this, value)
        const stack = (new Error().stack ?? "").split("\n").slice(1, 5).map((line) => line.replace(/https?:\/\/[^/]+\/assets\//, "").trim())
        note("write", { value: Number(value), before, stack })
      },
    })
    document.addEventListener("scroll", (event) => { if (event.target === scroller()) note("scroll") }, { capture: true, passive: true })
    let watched: Element | null = null
    const watch = () => {
      const el = scroller()
      if (el && el !== watched && el.firstElementChild) {
        watched = el
        new ResizeObserver(() => note("resize")).observe(el.firstElementChild)
        new ResizeObserver(() => note("resize-view")).observe(el)
      }
      requestAnimationFrame(watch)
    }
    requestAnimationFrame(watch)
  })
}

for (let round = 0; round < ROUNDS; round += 1) {
  test(`follow trace ${round}`, async ({ page }) => {
    if (!boot) throw new Error("boot failed")
    await installTrace(page)
    await page.setViewportSize({ width: 1440, height: HEIGHT })
    await page.goto(`${boot.baseUrl}/chat/${chatId}`)
    const distance = () => page.evaluate(() => {
      const el = document.querySelector("[data-transcript-scroller]")
      return el ? el.scrollHeight - el.clientHeight - el.scrollTop : Number.NaN
    })
    await expect(page.locator("[data-transcript-row-id]").first()).toBeVisible()
    await expect.poll(distance).toBeLessThanOrEqual(4)
    const prompt = ROUNDS === 1 ? "summarise the rail once" : `summarise the rail round ${round}`
    await page.getByRole("textbox", { name: "Chat input" }).click()
    await page.keyboard.insertText(prompt)
    await page.evaluate(() => { (Reflect.get(window, "__follow") as object[]).length = 0 })
    await page.keyboard.press("Enter")
    await expect(page.getByText(`Fixture agent reply: ${prompt}`)).toBeVisible()
    const outcome = await expect.poll(distance).toBeLessThanOrEqual(4).then(() => "follow", () => "lost")
    const events = await page.evaluate(() => Reflect.get(window, "__follow"))
    await appendFile(join(OUT, `${VARIANT}.jsonl`), JSON.stringify({ round, outcome, distance: await distance(), events }) + "\n")
    expect(outcome).toBe("follow")
  })
}
