import { test, expect, type Locator, type Page } from "@playwright/test"
import { appendFile, mkdir } from "node:fs/promises"
import { join } from "node:path"
import { bootKanna, type KannaBoot } from "../boot"
import { seedWorkspace } from "../workspace-fixture"
import { wsCommand } from "../ws-command"
import { seedVariableSession } from "./seed"
import { firstFullyVisible, geometry, scrollToY, settle, topOf, transcript, VIEWPORTS } from "./transcript-probe"

const VARIANT = process.env.R14ZL_VARIANT ?? "unknown"
const OUT = process.env.R14ZL_OUT ?? "/tmp/r14zl/follow"
const READ = "5e5510aa-0000-4000-8000-00000000c001"

let boot: KannaBoot | undefined
let chatId = ""

test.beforeAll(async ({ browser }) => {
  boot = await bootKanna({
    seed: async (home) => {
      await seedWorkspace(home, 0)
      await seedVariableSession(home, READ, 120, "Question 1 about the reading rail")
    },
    agent: "fixture",
  })
  const page = await browser.newPage()
  await page.goto(boot.baseUrl)
  await page.waitForSelector("[data-sidebar]", { state: "attached" })
  const imported = JSON.parse(await wsCommand(page, "import", { type: "sessions.importClaudeSession", sessionIds: [READ] }))
  chatId = imported.result?.results?.[0]?.chatId ?? ""
  await page.close()
  if (chatId === "") throw new Error("import failed")
  await mkdir(OUT, { recursive: true })
})

test.afterAll(async () => {
  await boot?.stop()
})

async function record(name: string, data: object) {
  await appendFile(join(OUT, `${VARIANT}.jsonl`), JSON.stringify({ variant: VARIANT, name, ...data }) + "\n")
}

async function openAtEndWithTailCard(page: Page, viewport: { width: number, height: number }) {
  if (!boot) throw new Error("boot failed")
  await page.setViewportSize(viewport)
  await page.goto(`${boot.baseUrl}/chat/${chatId}`)
  const scroller = transcript(page)
  await expect(scroller.locator("[data-transcript-row-id]").first()).toBeVisible()
  await scroller.evaluate((el) => {
    const card = document.createElement("div")
    card.dataset.tailCard = ""
    card.style.height = "90px"
    const footer = [...el.querySelectorAll(".empty\\:hidden")].filter((node) => !node.closest("[data-transcript-row-id]")).at(-1)
    if (!footer) throw new Error("no transcript footer")
    footer.append(card)
  })
  await scrollToY(scroller, "end")
  await settle(scroller)
  return scroller
}

async function swapTailCardBeforeNextFrame(scroller: Locator, scrollUpBy: number) {
  return await scroller.evaluate(async (el, up) => {
    const card = el.querySelector<HTMLElement>("[data-tail-card]")
    if (!card) throw new Error("no tail card")
    const before = el.scrollTop
    if (up > 0) el.scrollTop = before - up
    card.style.height = "76px"
    const clamped = el.scrollTop
    await Promise.resolve()
    card.style.height = "600px"
    return { before, clamped, distanceBeforeFrame: el.scrollHeight - el.clientHeight - el.scrollTop }
  }, scrollUpBy)
}

for (const viewport of VIEWPORTS) {
  test(`follow ${viewport.width}: content that shrinks at the end and grows again before the next frame does not count as the reader scrolling up`, async ({ page }) => {
    const scroller = await openAtEndWithTailCard(page, viewport)
    const swap = await swapTailCardBeforeNextFrame(scroller, 0)
    await settle(scroller)
    const after = await geometry(scroller)
    await record(`follow-clamp-${viewport.width}`, { ...swap, distance: after.max - after.scrollTop })
    expect(swap.clamped).toBeLessThan(swap.before)
    expect(after.max - after.scrollTop).toBeLessThanOrEqual(1)
  })

  test(`follow ${viewport.width}: a reader who scrolls up in the same frame as the end shrinks and grows stays on the row they scrolled to`, async ({ page }) => {
    const scroller = await openAtEndWithTailCard(page, viewport)
    const swap = await swapTailCardBeforeNextFrame(scroller, 200)
    const reading = firstFullyVisible(await geometry(scroller))
    await settle(scroller)
    const after = await geometry(scroller)
    await record(`follow-reader-${viewport.width}`, { ...swap, reading: reading.top, after: topOf(after, reading.id), distance: after.max - after.scrollTop })
    expect(topOf(after, reading.id)).toBe(reading.top)
    expect(after.max - after.scrollTop).toBeGreaterThan(200)
  })

  test(`follow ${viewport.width}: a reader who wheels up from the end is not pulled back when the end shrinks and grows`, async ({ page }) => {
    const scroller = await openAtEndWithTailCard(page, viewport)
    const box = await scroller.boundingBox()
    if (!box) throw new Error("no scroller box")
    await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2)
    await page.mouse.wheel(0, -200)
    await expect.poll(async () => { const g = await geometry(scroller); return g.max - g.scrollTop }).toBeGreaterThan(150)
    await settle(scroller)
    const reading = firstFullyVisible(await geometry(scroller))
    const swap = await swapTailCardBeforeNextFrame(scroller, 0)
    await settle(scroller)
    const after = await geometry(scroller)
    await record(`follow-wheel-${viewport.width}`, { ...swap, reading: reading.top, after: topOf(after, reading.id), distance: after.max - after.scrollTop })
    expect(topOf(after, reading.id)).toBe(reading.top)
  })
}
