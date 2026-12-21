import { test, expect, type Page } from "@playwright/test"
import { appendFile, mkdir, writeFile } from "node:fs/promises"
import { join } from "node:path"
import { bootKanna, type KannaBoot } from "../boot"
import { seedWorkspace } from "../workspace-fixture"
import { wsCommand } from "../ws-command"
import { seedVariableSession } from "./seed"
import { geometry, grow, holdHistory, settle, SETTLE_FRAME_LIMIT, topOf, transcript, VIEWPORTS, type Geometry, type RowBox } from "./transcript-probe"

const VARIANT = process.env.R14ZL_VARIANT ?? "unknown"
const OUT = process.env.R14ZL_OUT ?? "/tmp/r14zl/portal"
const READ = "5e5510aa-0000-4000-8000-00000000c004"
const TURNS = 700
const LATE = 37.25
const NOTE = "notes.md"

let boot: KannaBoot | undefined
let chatId = ""

test.beforeAll(async ({ browser }) => {
  boot = await bootKanna({
    seed: async (home) => {
      await seedWorkspace(home, 0)
      const cwd = join(home, "work/alpha/kanna-app")
      await mkdir(cwd, { recursive: true })
      const note = join(cwd, NOTE)
      await writeFile(note, "# Rail notes\n\nSynthetic note for the preview regression.\n")
      await seedVariableSession(home, READ, TURNS, "Question 1 about the preview rail", ` See [${NOTE}](${note}).`)
    },
    agent: "fixture",
  })
  const page = await browser.newPage()
  await page.goto(boot.baseUrl)
  await page.waitForSelector("[data-sidebar]", { state: "attached" })
  chatId = JSON.parse(await wsCommand(page, "import", { type: "sessions.importClaudeSession", sessionIds: [READ] })).result.results[0].chatId
  await page.close()
  await mkdir(OUT, { recursive: true })
})

test.afterAll(async () => {
  await boot?.stop()
})

async function record(name: string, data: object) {
  await appendFile(join(OUT, `${VARIANT}.jsonl`), JSON.stringify({ variant: VARIANT, name, ...data }) + "\n")
}

async function selectionBox(page: Page) {
  return await page.evaluate(() => {
    const selection = window.getSelection()
    if (!selection || selection.rangeCount === 0) return { text: "", top: null }
    return { text: selection.toString(), top: selection.getRangeAt(0).getBoundingClientRect().top }
  })
}

function cutByTop(g: Geometry): RowBox {
  const row = g.rows.find((candidate) => candidate.top < g.viewTop && candidate.bottom > g.viewTop)
  if (!row) throw new Error("no row cut by the top edge")
  return row
}

async function dialogState(page: Page, rowId: string) {
  return await page.evaluate((id) => {
    const dialog = document.querySelector<HTMLElement>("[role='dialog']")
    const scroller = document.querySelector("[data-transcript-scroller]")
    const row = document.querySelector(`[data-transcript-row-id="${CSS.escape(id)}"]`)
    const trigger = row?.querySelector<HTMLElement>("[data-r14zl-trigger]") ?? null
    if (!dialog || !scroller) return null
    const box = dialog.getBoundingClientRect()
    const centre = document.elementFromPoint(box.left + box.width / 2, box.top + box.height / 2)
    const triggerBox = trigger?.getBoundingClientRect() ?? null
    const overTrigger = triggerBox ? document.elementFromPoint(triggerBox.left + triggerBox.width / 2, triggerBox.top + triggerBox.height / 2) : null
    let fixedAncestor: string | null = null
    for (let node: HTMLElement | null = dialog; node; node = node.parentElement) {
      if (getComputedStyle(node).position === "fixed") {
        fixedAncestor = node === dialog ? "self" : node.tagName
        break
      }
    }
    return {
      insideScroller: scroller.contains(dialog),
      portalParent: dialog.parentElement === document.body ? "body" : dialog.closest("body > *") === null ? null : "body-child",
      position: getComputedStyle(dialog).position,
      fixedAncestor,
      zIndex: getComputedStyle(dialog).zIndex,
      box: { top: box.top, left: box.left, width: box.width, height: box.height },
      centreInDialog: centre !== null && dialog.contains(centre),
      triggerCovered: triggerBox === null ? null : overTrigger !== null && !scroller.contains(overTrigger),
      focusInDialog: document.activeElement !== null && dialog.contains(document.activeElement),
    }
  }, rowId)
}

for (const viewport of VIEWPORTS) {
  test(`portal ${viewport.width}: a file preview opened from a transcript row with the keyboard is portaled out of the list, fixed and on top, traps focus, keeps the row, the selection and itself exactly in place through a late growth and a held-history prepend, and gives focus back to its trigger on Escape`, async ({ page }) => {
    if (!boot) throw new Error("boot failed")
    const hold = await holdHistory(page)
    await page.setViewportSize(viewport)
    await page.goto(`${boot.baseUrl}/chat/${chatId}`)
    const scroller = transcript(page)
    await expect(scroller.locator("[data-transcript-row-id]").first()).toBeVisible()
    await settle(scroller)
    await expect.poll(async () => {
      await scroller.evaluate((el) => { el.scrollTop = 0 })
      return hold.held.length
    }).toBeGreaterThan(0)
    const top = await geometry(scroller)
    const straddle = top.rows.filter((row) => row.top >= top.viewTop)[2]
    if (!straddle) throw new Error("fewer than three rows below the start")
    await scroller.evaluate((el, by) => { el.scrollTop += by }, straddle.top - top.viewTop + 20)
    await settle(scroller)
    const start = await geometry(scroller)
    const cut = cutByTop(start)
    const cards = start.rows.filter((row) => row.top >= start.viewTop && row.bottom <= start.viewBottom && /-a\d+-text-0$/.test(row.id))
    const card = cards[0]
    const selected = cards[1] ?? cards[0]
    if (!card) throw new Error("no answer row with a file link is fully visible")
    const cardRow = scroller.locator(`[data-transcript-row-id="${card.id}"]`)
    const trigger = cardRow.getByRole("button", { name: new RegExp(`^Preview, ${NOTE.replace(".", "\\.")},`) })
    await expect(trigger).toBeVisible()
    await trigger.evaluate((el) => { el.dataset.r14zlTrigger = "true" })
    await scroller.locator(`[data-transcript-row-id="${selected.id}"]`).getByText(/^Answer/).first().click({ clickCount: 3 })
    await settle(scroller)
    const selectionBefore = await selectionBox(page)
    expect(selectionBefore.text.length).toBeGreaterThan(0)
    const before = await geometry(scroller)
    await trigger.focus()
    await expect(trigger).toBeFocused()
    await page.keyboard.press("Enter")
    const dialog = page.getByRole("dialog")
    await expect(dialog).toBeVisible()
    await expect(dialog.getByText("Synthetic note for the preview regression.")).toBeVisible()
    await expect.poll(() => dialog.evaluate((el) => el.getAnimations({ subtree: true }).filter((animation) => animation.playState === "running").length)).toBe(0)
    const opened = await dialogState(page, card.id)
    const selectionOpen = await selectionBox(page)
    const tabbed: boolean[] = []
    for (let step = 0; step < 6; step += 1) {
      await page.keyboard.press("Tab")
      tabbed.push(await dialog.evaluate((el) => document.activeElement !== null && el.contains(document.activeElement)))
    }
    await grow(scroller, cut.id, LATE)
    const lateFrames = await settle(scroller)
    const afterLate = await geometry(scroller)
    const selectionLate = await selectionBox(page)
    const heightBefore = await scroller.evaluate((el) => el.scrollHeight)
    hold.release()
    await expect.poll(() => scroller.evaluate((el) => el.scrollHeight)).toBeGreaterThan(heightBefore)
    const prependFrames = await settle(scroller)
    const afterPrepend = await geometry(scroller)
    const selectionPrepend = await selectionBox(page)
    const held = await dialogState(page, card.id)
    await page.keyboard.press("Escape")
    await expect(dialog).toHaveCount(0)
    const returned = await page.evaluate((id) => {
      const active = document.activeElement
      return {
        rowId: active?.closest("[data-transcript-row-id]")?.getAttribute("data-transcript-row-id") ?? null,
        name: active?.getAttribute("aria-label") ?? null,
        tag: active?.tagName ?? null,
        marked: active instanceof HTMLElement && active.dataset.r14zlTrigger === "true",
        sameRowMounted: document.querySelector(`[data-transcript-row-id="${CSS.escape(id)}"]`) !== null,
      }
    }, card.id)
    const closedFrames = await settle(scroller)
    const closed = await geometry(scroller)
    const selectionClosed = await selectionBox(page)
    await record(`portal-${viewport.width}`, {
      card: card.id, selected: selected.id, cut: cut.id,
      opened, held, tabbed, returned,
      rowTop: { before: topOf(before, card.id), late: topOf(afterLate, card.id), prepend: topOf(afterPrepend, card.id), closed: topOf(closed, card.id) },
      selection: { before: selectionBefore.top, open: selectionOpen.top, late: selectionLate.top, prepend: selectionPrepend.top, closed: selectionClosed.top, sameText: [selectionOpen, selectionLate, selectionPrepend, selectionClosed].map((s) => s.text === selectionBefore.text) },
      frames: { late: lateFrames, prepend: prependFrames, closed: closedFrames },
    })
    expect(opened).not.toBeNull()
    expect(opened?.insideScroller).toBe(false)
    expect(opened?.fixedAncestor).not.toBeNull()
    expect(opened?.centreInDialog).toBe(true)
    expect(opened?.triggerCovered).toBe(true)
    expect(opened?.focusInDialog).toBe(true)
    expect(tabbed).toEqual([true, true, true, true, true, true])
    expect(lateFrames).toBeLessThanOrEqual(SETTLE_FRAME_LIMIT)
    expect(prependFrames).toBeLessThanOrEqual(SETTLE_FRAME_LIMIT)
    expect(held?.box).toEqual(opened?.box)
    expect(held?.focusInDialog).toBe(true)
    expect(held?.centreInDialog).toBe(true)
    expect(topOf(afterLate, card.id)).toBe(topOf(before, card.id))
    expect(topOf(afterPrepend, card.id)).toBe(topOf(before, card.id))
    expect(selectionOpen).toEqual(selectionBefore)
    expect(selectionLate).toEqual(selectionBefore)
    expect(selectionPrepend).toEqual(selectionBefore)
    expect(returned.marked).toBe(true)
    expect(returned.rowId).toBe(card.id)
    expect(topOf(closed, card.id)).toBe(topOf(before, card.id))
    expect(selectionClosed).toEqual(selectionBefore)
  })
}
