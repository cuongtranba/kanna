import { test, expect, type Locator, type Page } from "@playwright/test"
import { appendFile, mkdir } from "node:fs/promises"
import { join } from "node:path"
import { bootKanna, type KannaBoot } from "../boot"
import { fixtureAgentPrompts, writeFixtureScenarios } from "../fixture-agent"
import { seedWorkspace } from "../workspace-fixture"
import { wsCommand } from "../ws-command"
import { seedVariableSession } from "./seed"
import { firstFullyVisible, geometry, openReadingPosition, scrollToY, settle as settleScroll, VIEWPORTS } from "./transcript-probe"

const VARIANT = process.env.R14ZL_VARIANT ?? "unknown"
const OUT = process.env.R14ZL_OUT ?? "/tmp/r14zl/memory"
const [PHONE, TABLET, DESKTOP] = VIEWPORTS
const session = (index: number) => `5e5510aa-0000-4000-8000-00000000e00${index}`
const READ = "Question 1 about the reading rail"
const OTHER = "Question 1 about the other rail"
const FILLERS = [1, 2, 3, 4].map((index) => `Filler ${index} about the rail`)
const TITLES = [READ, OTHER, ...FILLERS]

let boot: KannaBoot | undefined
const chatIds = new Map<string, string>()

test.beforeAll(async ({ browser }) => {
  boot = await bootKanna({
    seed: async (home) => {
      await seedWorkspace(home, 0)
      for (const [index, title] of TITLES.entries()) await seedVariableSession(home, session(index), index < 2 ? 700 : 6, title)
    },
    agent: "fixture",
  })
  const page = await browser.newPage()
  await page.goto(boot.baseUrl)
  await page.waitForSelector("[data-sidebar]", { state: "attached" })
  const imported = JSON.parse(await wsCommand(page, "import", { type: "sessions.importClaudeSession", sessionIds: TITLES.map((_, index) => session(index)) }))
  const results: Array<{ chatId?: string }> = imported.result?.results ?? []
  for (const [index, title] of TITLES.entries()) {
    const chatId = results[index]?.chatId
    if (chatId) chatIds.set(title, chatId)
  }
  await page.close()
  if (chatIds.size < TITLES.length) throw new Error(`import failed: ${JSON.stringify(imported)}`)
  await mkdir(OUT, { recursive: true })
})

test.afterAll(async () => {
  await boot?.stop()
})

async function settle(scroller: Locator) {
  const frames = await settleScroll(scroller)
  await expect.poll(() => scroller.evaluate((el) => el.getAnimations({ subtree: true }).filter((animation) => animation instanceof CSSAnimation && animation.animationName === "kanna-transcript-row-in" && animation.playState === "running").length)).toBe(0)
  return frames
}

async function record(name: string, data: object) {
  await appendFile(join(OUT, `${VARIANT}.jsonl`), JSON.stringify({ variant: VARIANT, name, ...data }) + "\n")
}

function shownTranscript(page: Page): Locator {
  return page.locator("[data-transcript-scroller]").filter({ visible: true })
}

function composer(page: Page): Locator {
  return page.getByRole("textbox", { name: "Chat input" }).filter({ visible: true })
}

async function composerState(page: Page) {
  return await composer(page).evaluate((el) => ({ draft: el instanceof HTMLTextAreaElement ? el.value : el.textContent, focused: el === document.activeElement }))
}

async function open(page: Page, title: string, viewport: { width: number, height: number }) {
  if (!boot) throw new Error("boot failed")
  await page.setViewportSize(viewport)
  await page.goto(`${boot.baseUrl}/chat/${chatIds.get(title)}`)
  const scroller = shownTranscript(page)
  await expect(scroller.locator("[data-transcript-row-id]").first()).toBeVisible()
  await settle(scroller)
  return scroller
}

async function cross(page: Page, viewport: { width: number, height: number }, ids: readonly string[]) {
  await page.setViewportSize(viewport)
  await expect(page.locator("[data-pane-mobile]")).toHaveCount(viewport === PHONE ? 1 : 0)
  for (const id of ids) await expect(page.locator(`[data-transcript-row-id="${id}"]`)).toHaveCount(1)
}

async function openFromSidebar(page: Page, title: string) {
  await page.getByRole("region", { name: "Recent sessions" }).getByRole("button", { name: new RegExp(`^${title}`) }).click()
  await expect(page).toHaveURL(new RegExp(chatIds.get(title) ?? title))
  await expect(shownTranscript(page).locator("[data-transcript-row-id]").first()).toBeVisible()
}

async function distance(scroller: Locator): Promise<number> {
  const g = await geometry(scroller)
  return g.rows.length === 0 ? Number.NaN : g.max - g.scrollTop
}

async function offsetOf(scroller: Locator, id: string): Promise<number | null> {
  const g = await geometry(scroller)
  const row = g.rows.find((candidate) => candidate.id === id)
  return row ? row.top - g.viewTop : null
}

async function reading(scroller: Locator) {
  const g = await geometry(scroller)
  const row = firstFullyVisible(g)
  return { id: row.id, offset: row.top - g.viewTop, distance: g.max - g.scrollTop }
}

async function readRow(page: Page, fromEnd = 1600) {
  const scroller = shownTranscript(page)
  await openReadingPosition(page, scroller, fromEnd)
  return await reading(scroller)
}

for (const wide of [TABLET, DESKTOP]) {
  test(`memory ${wide.width}: a reader at the end is still at the end on the other side of the phone breakpoint and back, and still follows a new reply`, async ({ page }) => {
    const scroller = await open(page, OTHER, wide)
    await expect.poll(() => distance(scroller)).toBeLessThanOrEqual(1)
    for (const viewport of [PHONE, wide]) {
      await page.setViewportSize(viewport)
      await expect.poll(() => distance(scroller)).toBeLessThanOrEqual(1)
    }
    const prompt = `summarise the rail after crossing at ${wide.width}`
    await composer(page).click()
    await page.keyboard.insertText(prompt)
    await page.keyboard.press("Enter")
    await expect(page.getByText(`Fixture agent reply: ${prompt}`)).toBeVisible()
    await expect.poll(() => distance(scroller)).toBeLessThanOrEqual(1)
  })

  test(`memory ${wide.width}: crossing the phone breakpoint three times over keeps the same row at the same offset every time`, async ({ page }) => {
    const scroller = await open(page, READ, wide)
    const point = await readRow(page)
    const seen: Array<{ width: number, offset: number | null, frames: number }> = []
    for (let round = 0; round < 3; round += 1) {
      for (const viewport of [PHONE, wide]) {
        await cross(page, viewport, [point.id])
        const frames = await settle(scroller)
        seen.push({ width: viewport.width, offset: await offsetOf(scroller, point.id), frames })
      }
    }
    await record(`aba-${wide.width}`, { point, seen })
    expect(seen.map((step) => step.offset)).toEqual(seen.map(() => point.offset))
  })

  test(`memory ${wide.width}: the row the reader moves to on the phone side is the row kept on the way back`, async ({ page }) => {
    const scroller = await open(page, READ, wide)
    const first = await readRow(page)
    await cross(page, PHONE, [first.id])
    await settle(scroller)
    const second = await readRow(page, 5200)
    await cross(page, wide, [second.id])
    await settle(scroller)
    const back = await offsetOf(scroller, second.id)
    await record(`moved-${wide.width}`, { first, second, back })
    expect(second.id).not.toBe(first.id)
    expect(back).toBe(second.offset)
  })

  test(`memory ${wide.width}: after crossing, a wheel scroll moves the reader and is never pulled back`, async ({ page }) => {
    const scroller = await open(page, READ, wide)
    const point = await readRow(page)
    await cross(page, PHONE, [point.id])
    await settle(scroller)
    const before = await geometry(scroller)
    const box = await scroller.boundingBox()
    if (!box) throw new Error("no scroller box")
    await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2)
    await page.mouse.wheel(0, -240)
    await expect.poll(async () => (await geometry(scroller)).scrollTop).toBeLessThan(before.scrollTop - 200)
    await settle(scroller)
    const after = await offsetOf(scroller, point.id)
    await record(`wheel-${wide.width}`, { point, before: before.scrollTop, after })
    expect(after).not.toBeNull()
    expect((after ?? 0) - point.offset).toBeGreaterThan(200)
  })
}

test("memory 1440: two panes folded into the phone layout and unfolded again each keep their own row", async ({ page }) => {
  await open(page, READ, DESKTOP)
  const left = await readRow(page, 1600)
  await openFromSidebar(page, OTHER)
  await page.getByRole("button", { name: "Split right" }).click()
  await expect(page.locator("[data-pane-id]")).toHaveCount(2)
  const inPane = (title: string) => page.locator("[data-pane-id]").filter({ has: page.locator('[role="tab"][aria-selected="true"]').filter({ hasText: title }) }).locator("[data-transcript-scroller]").filter({ visible: true })
  await settle(inPane(READ))
  for (const [title, fromEnd] of [[READ, 1600], [OTHER, 4000]] as const) {
    await expect(async () => {
      await openReadingPosition(page, inPane(title), fromEnd)
      expect(await distance(inPane(title))).toBeGreaterThan(1000)
    }).toPass()
  }
  await settle(inPane(READ))
  await settle(inPane(OTHER))
  const before = { left: await reading(inPane(READ)), right: await reading(inPane(OTHER)) }
  await page.setViewportSize(PHONE)
  await expect(page.locator("[data-pane-id]")).toHaveCount(1)
  await expect(shownTranscript(page).locator(`[data-transcript-row-id="${before.right.id}"]`)).toHaveCount(1)
  await settle(shownTranscript(page))
  const folded = await offsetOf(shownTranscript(page), before.right.id)
  await page.setViewportSize(DESKTOP)
  await expect(page.locator("[data-pane-id]")).toHaveCount(2)
  await expect(inPane(READ).locator(`[data-transcript-row-id="${before.left.id}"]`)).toHaveCount(1)
  await expect(inPane(OTHER).locator(`[data-transcript-row-id="${before.right.id}"]`)).toHaveCount(1)
  await settle(inPane(READ))
  await settle(inPane(OTHER))
  const after = { left: await offsetOf(inPane(READ), before.left.id), right: await offsetOf(inPane(OTHER), before.right.id) }
  await record("panes-1440", { left, before, folded, after })
  expect(before.left.id).not.toBe(before.right.id)
  expect(folded).toBe(before.right.offset)
  expect(after).toEqual({ left: before.left.offset, right: before.right.offset })
})

test("memory 1440: a row from an older page of history is kept across the breakpoint", async ({ page }) => {
  const scroller = await open(page, READ, DESKTOP)
  const start = (await geometry(scroller)).max
  await expect.poll(async () => {
    await scrollToY(scroller, 0)
    return (await geometry(scroller)).max
  }).toBeGreaterThan(start * 2)
  await settle(scroller)
  await scrollToY(scroller, Math.round((await geometry(scroller)).max * 0.3))
  await settle(scroller)
  const point = await reading(scroller)
  const kept: Array<number | null> = []
  for (const viewport of [PHONE, DESKTOP]) {
    await cross(page, viewport, [point.id])
    await settle(scroller)
    kept.push(await offsetOf(scroller, point.id))
  }
  await record("older-1440", { point, kept })
  expect(kept).toEqual([point.offset, point.offset])
})

test("memory 1440: a chat dropped from the mounted tabs comes back to its row, and to the next row when that one was deleted meanwhile", async ({ page }) => {
  if (!boot) throw new Error("boot failed")
  const home = boot.kannaHome
  await open(page, FILLERS[0], DESKTOP)
  await openFromSidebar(page, READ)
  await expect(page.getByRole("tab")).toHaveCount(2)
  const scroller = shownTranscript(page)
  await settle(scroller)
  await openReadingPosition(page, scroller, 1600)
  const g = await geometry(scroller)
  const answer = g.rows.find((row) => /-a\d+-text-0$/.test(row.id) && row.top > g.viewTop + 40)
  if (!answer) throw new Error("no answer row in view")
  await scrollToY(scroller, g.scrollTop + answer.top - g.viewTop - 10)
  await settle(scroller)
  const placed = await geometry(scroller)
  const index = placed.rows.findIndex((row) => row.id === answer.id)
  const point = { id: answer.id, offset: placed.rows[index].top - placed.viewTop }
  const next = { id: placed.rows[index + 1].id, offset: placed.rows[index + 1].top - placed.viewTop }
  const row = (id: string) => page.locator(`[data-transcript-row-id="${id}"]`)
  const leave = async () => {
    for (const title of FILLERS) await openFromSidebar(page, title)
    await expect(row(point.id)).toHaveCount(0)
    await expect(row(next.id)).toHaveCount(0)
  }
  await leave()
  await openFromSidebar(page, READ)
  await expect(row(point.id)).toHaveCount(1)
  await settle(shownTranscript(page))
  const returned = await offsetOf(shownTranscript(page), point.id)
  await leave()
  const prompt = "retract the row being read while its chat is not mounted"
  await writeFixtureScenarios(home, { [prompt]: { retract: [point.id.replace(/-a(\d+)-text-\d+$/, "-m$1")], reply: "Fixture retracted unmounted" } })
  await wsCommand(page, "send", { type: "chat.send", chatId: chatIds.get(READ), content: prompt, provider: "claude" })
  await expect.poll(async () => (await fixtureAgentPrompts(home)).includes(prompt)).toBe(true)
  await openFromSidebar(page, READ)
  await expect(row(next.id)).toHaveCount(1)
  await expect(row(point.id)).toHaveCount(0)
  await settle(shownTranscript(page))
  const fallback = await offsetOf(shownTranscript(page), next.id)
  await record("evicted-1440", { point, next, returned, fallback })
  expect(returned).toBe(point.offset)
  expect(fallback).toBe(next.offset)
})

test("memory 1440: closing a chat's tab forgets its row, opening the chat again starts at the end", async ({ page }) => {
  await open(page, OTHER, DESKTOP)
  await openFromSidebar(page, READ)
  await readRow(page)
  const tab = page.getByRole("tab", { name: new RegExp(READ) })
  await tab.focus()
  await page.keyboard.press("Delete")
  await expect(tab).toHaveCount(0)
  await openFromSidebar(page, READ)
  await settle(shownTranscript(page))
  await expect.poll(() => distance(shownTranscript(page))).toBeLessThanOrEqual(1)
})

test("memory 1440: an unsent draft, the caret's composer and the row being read all survive the breakpoint", async ({ page }) => {
  const scroller = await open(page, READ, DESKTOP)
  const point = await readRow(page)
  await composer(page).focus()
  await page.keyboard.insertText("half a thought about the rail")
  await settle(scroller)
  const typed = await offsetOf(scroller, point.id)
  const kept: object[] = []
  for (const viewport of [PHONE, DESKTOP]) {
    await cross(page, viewport, [point.id])
    await settle(scroller)
    kept.push({ offset: await offsetOf(scroller, point.id), ...await composerState(page) })
  }
  await composer(page).fill("")
  await record("draft-1440", { point, typed, kept })
  expect(kept).toEqual([PHONE, DESKTOP].map(() => ({ offset: point.offset, draft: "half a thought about the rail", focused: true })))
})

test("memory 1440: selected text stays selected across the breakpoint, with the row being read at the same offset", async ({ page }) => {
  const scroller = await open(page, READ, DESKTOP)
  const { id } = await readRow(page)
  await scroller.locator(`[data-transcript-row-id="${id}"]`).getByText(/Question|Answer/).first().click({ clickCount: 3 })
  await settle(scroller)
  const point = await reading(scroller)
  const selected = () => page.evaluate(() => {
    const selection = window.getSelection()
    const node = selection?.anchorNode
    return { text: selection?.toString().trim() ?? "", row: (node instanceof Element ? node : node?.parentElement)?.closest("[data-transcript-row-id]")?.getAttribute("data-transcript-row-id") ?? null }
  })
  const before = await selected()
  const kept: object[] = []
  for (const viewport of [PHONE, DESKTOP]) {
    await cross(page, viewport, [id, point.id])
    await expect.poll(selected).toEqual(before)
    await settle(scroller)
    kept.push({ offset: await offsetOf(scroller, point.id), selection: await selected() })
  }
  await record("selection-1440", { point, before, kept })
  expect(before.row).toBe(id)
  expect(kept).toEqual([PHONE, DESKTOP].map(() => ({ offset: point.offset, selection: before })))
})
