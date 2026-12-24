import { test, expect, type Locator, type Page } from "@playwright/test"
import { execFileSync } from "node:child_process"
import { writeFile } from "node:fs/promises"
import { join } from "node:path"
import { bootKanna, type KannaBoot } from "#e2e/boot.ts"
import { fixtureSessions, seedWorkspace } from "#e2e/workspace-fixture.ts"
import { wsCommand } from "#e2e/ws-command.ts"

const RAIL = "Review sidebar layout for the session rail"
const PALETTE = "Refine the command palette shortcuts"
const RECONNECT = "Investigate reconnect duplicate events"
const PANE_MIN_WIDTH = 360
const DRAFT = "Draft kept while panes fold"

let boot: KannaBoot | undefined
const chatIds = new Map<string, string>()

function git(cwd: string, args: string[]) {
  execFileSync("git", args, { cwd, stdio: "ignore", env: { ...process.env, GIT_TERMINAL_PROMPT: "0", GIT_AUTHOR_NAME: "Fixture", GIT_AUTHOR_EMAIL: "fixture@example.invalid", GIT_COMMITTER_NAME: "Fixture", GIT_COMMITTER_EMAIL: "fixture@example.invalid" } })
}

test.beforeAll(async ({ browser }) => {
  boot = await bootKanna({
    agent: "fixture",
    seed: async (home) => {
      await seedWorkspace(home, 0)
      const repo = join(home, "work/alpha/kanna-app")
      await writeFile(join(repo, "rail.ts"), "export const RAIL_SECTIONS = [\"Pinned\", \"Recent\"]\n")
      git(repo, ["init", "-q", "-b", "main"])
      git(repo, ["add", "."])
      git(repo, ["commit", "-q", "-m", "fixture: initial rail"])
      await writeFile(join(repo, "rail.ts"), "export const RAIL_SECTIONS = [\"Pinned\", \"Recent\", \"All\"]\n")
    },
  })
  const page = await browser.newPage()
  await page.goto(boot.baseUrl)
  await page.waitForSelector("[data-sidebar]", { state: "attached" })
  const sessions = fixtureSessions(0)
  const imported = JSON.parse(await wsCommand(page, "import", { type: "sessions.importClaudeSession", sessionIds: sessions.map((session) => session.id) }))
  const results: Array<{ chatId?: string }> = imported.result?.results ?? []
  sessions.forEach((session, index) => {
    const chatId = results[index]?.chatId
    if (chatId) chatIds.set(session.title, chatId)
  })
  await page.close()
})

test.afterAll(async () => {
  await boot?.stop()
})

function panes(page: Page) {
  return page.locator("[data-pane-id]")
}

function paneShowing(page: Page, title: string) {
  return panes(page).filter({ has: page.locator('[role="tab"][aria-selected="true"]').filter({ hasText: title }) })
}

async function widths(page: Page): Promise<number[]> {
  return await panes(page).evaluateAll((nodes) => nodes.map((node) => Math.round(node.getBoundingClientRect().width)))
}

async function openRail(page: Page, title: string) {
  await page.getByRole("region", { name: "Recent sessions" }).getByRole("button", { name: new RegExp(`^${title}`) }).click()
  await expect(page.getByRole("tab", { name: new RegExp(title) })).toHaveAttribute("aria-selected", "true")
}

async function threeColumns(page: Page) {
  if (!boot) throw new Error("boot failed")
  await page.setViewportSize({ width: 1440, height: 900 })
  await page.goto(`${boot.baseUrl}/chat/${chatIds.get(RAIL)}`)
  await expect(page.getByRole("heading", { level: 2, name: RAIL, exact: true })).toBeVisible()
  await openRail(page, PALETTE)
  await page.getByRole("button", { name: "Split right" }).click()
  await expect(panes(page)).toHaveCount(2)
  await page.getByRole("separator", { name: "Resize columns" }).focus()
  for (let step = 0; step < 10; step += 1) await page.keyboard.press("ArrowLeft")
  await paneShowing(page, RAIL).getByRole("textbox", { name: "Chat input" }).click()
  await page.keyboard.press("ControlOrMeta+b")
  await expect(page.getByRole("region", { name: "Inspector" })).toBeVisible()
  await expect(panes(page)).toHaveCount(3)
}

async function expectReachableWithin(buttons: Locator, bounds: { left: number; right: number }) {
  const all = await buttons.filter({ visible: true }).all()
  expect(all.length).toBeGreaterThan(0)
  for (const button of all) {
    const inScrollList = await button.evaluate((element) => {
      for (let node = element.parentElement; node; node = node.parentElement) {
        const overflow = getComputedStyle(node).overflowY
        if ((overflow === "auto" || overflow === "scroll") && node.scrollHeight > node.clientHeight + 1) return true
      }
      return false
    })
    if (inScrollList) await button.scrollIntoViewIfNeeded()
    const name = (await button.getAttribute("aria-label")) ?? (await button.innerText())
    const hit = await button.evaluate((element) => {
      const box = element.getBoundingClientRect()
      const top = document.elementFromPoint(box.left + box.width / 2, box.top + box.height / 2)
      return { left: Math.round(box.left), right: Math.round(box.right), hit: top !== null && (element === top || element.contains(top)) }
    })
    expect({ name, ...hit, inside: hit.left >= bounds.left - 1 && hit.right <= bounds.right + 1 }).toEqual({ name, ...hit, inside: true, hit: true })
  }
}

async function expectPaneActionsReachable(page: Page) {
  for (const pane of await panes(page).all()) {
    const box = await pane.boundingBox()
    if (!box) throw new Error("pane has no box")
    await expectReachableWithin(pane.locator("[data-chat-navbar] button, form button, [role=region][aria-label=Inspector] button, [role=region][aria-label=Inspector] [role=tab]"), { left: box.x, right: box.x + box.width })
  }
}

test("three columns at 1440 hold every pane at its usable minimum, so every chat and Inspector action stays inside its pane and clickable", async ({ page }) => {
  await threeColumns(page)
  for (const width of await widths(page)) expect(width).toBeGreaterThanOrEqual(PANE_MIN_WIDTH - 1)
  await expectPaneActionsReachable(page)
})

test("a single pane fills the width beside the rail instead of shrinking to its content", async ({ page }) => {
  if (!boot) throw new Error("boot failed")
  await page.setViewportSize({ width: 1440, height: 900 })
  await page.goto(`${boot.baseUrl}/chat/${chatIds.get(RAIL)}`)
  await expect(page.getByRole("heading", { level: 2, name: RAIL, exact: true })).toBeVisible()
  await expect(panes(page)).toHaveCount(1)
  const pane = await panes(page).first().boundingBox()
  if (!pane) throw new Error("pane has no box")
  expect(pane.x + pane.width).toBeGreaterThanOrEqual(1440 - 16)
  expect(pane.width).toBeGreaterThan(900)
})

test("a dragged separator and the keyboard resize shortcut both stop at the usable minimum", async ({ page }) => {
  if (!boot) throw new Error("boot failed")
  await page.setViewportSize({ width: 1440, height: 900 })
  await page.goto(`${boot.baseUrl}/chat/${chatIds.get(RAIL)}`)
  await expect(page.getByRole("heading", { level: 2, name: RAIL, exact: true })).toBeVisible()
  await openRail(page, PALETTE)
  await page.getByRole("button", { name: "Split right" }).click()
  await expect(panes(page)).toHaveCount(2)
  const handle = await page.getByRole("separator", { name: "Resize columns" }).boundingBox()
  if (!handle) throw new Error("no separator")
  await page.mouse.move(handle.x + handle.width / 2, handle.y + handle.height / 2)
  await page.mouse.down()
  await page.mouse.move(0, handle.y + handle.height / 2, { steps: 12 })
  await page.mouse.up()
  await expect.poll(async () => (await widths(page))[0]).toBeGreaterThanOrEqual(PANE_MIN_WIDTH - 1)
  expect((await widths(page))[0]).toBeLessThan(PANE_MIN_WIDTH + 20)

  await paneShowing(page, PALETTE).getByRole("textbox", { name: "Chat input" }).click()
  const before = await widths(page)
  for (let step = 0; step < 20; step += 1) await page.keyboard.press("Meta+Control+Shift+ArrowRight")
  await expect.poll(async () => (await widths(page))[0]).toBeGreaterThan((before[0] ?? 0) + 100)
  await expect.poll(async () => (await widths(page))[1]).toBeGreaterThanOrEqual(PANE_MIN_WIDTH - 1)
  expect((await widths(page))[1]).toBeLessThan(PANE_MIN_WIDTH + 60)
})

test("a persisted layout narrower than the minimum is restored with every pane at its usable width", async ({ page }) => {
  if (!boot) throw new Error("boot failed")
  const tab = (title: string) => ({ tabId: `chat_${chatIds.get(title)}`, target: { kind: "chat", chatId: chatIds.get(title) }, createdAt: 0 })
  const persisted = {
    state: {
      layout: {
        root: { kind: "group", id: "group-1", direction: "horizontal", sizes: [0.04, 0.96], children: [
          { kind: "pane", id: "pane-1", tabs: [tab(RAIL)], focusedTabId: tab(RAIL).tabId },
          { kind: "pane", id: "pane-2", tabs: [tab(PALETTE)], focusedTabId: tab(PALETTE).tabId },
        ] },
        focusedPaneId: "pane-2",
      },
      nodeSequence: 2,
      recentTabIds: [],
    },
    version: 2,
  }
  await page.addInitScript((value) => window.localStorage.setItem("pane-layouts", value), JSON.stringify(persisted))
  await page.setViewportSize({ width: 1440, height: 900 })
  await page.goto(`${boot.baseUrl}/chat/${chatIds.get(PALETTE)}`)
  await expect(panes(page)).toHaveCount(2)
  await expect.poll(async () => Math.min(...(await widths(page)))).toBeGreaterThanOrEqual(PANE_MIN_WIDTH - 1)
})

test("shrinking the window folds columns into tabs keeping every tab, the draft and focus, and widening restores the columns", async ({ page }) => {
  await threeColumns(page)
  const composer = paneShowing(page, RAIL).getByRole("textbox", { name: "Chat input" })
  await composer.click()
  await page.keyboard.insertText(DRAFT)
  const tabsBefore = await page.getByRole("tab").filter({ has: page.locator("[data-flip-title]") }).count()

  await page.setViewportSize({ width: 1100, height: 900 })
  await expect(panes(page)).toHaveCount(2)
  await expect(page.locator("[data-pane-folded=true]")).toHaveCount(1)
  for (const width of await widths(page)) expect(width).toBeGreaterThanOrEqual(PANE_MIN_WIDTH - 1)
  await expect(page.locator("[data-tab-id]")).toHaveCount(tabsBefore)
  await expect(paneShowing(page, RAIL).getByRole("textbox", { name: "Chat input" })).toHaveText(DRAFT)
  await expect.poll(() => page.evaluate(() => document.activeElement?.getAttribute("aria-label"))).toBe("Chat input")

  await page.setViewportSize({ width: 900, height: 900 })
  await expect(panes(page)).toHaveCount(1)
  await expect(page.locator("[data-tab-id]")).toHaveCount(tabsBefore)
  await expect(paneShowing(page, RAIL).getByRole("textbox", { name: "Chat input" })).toHaveText(DRAFT)
  await page.getByRole("tab", { name: new RegExp(PALETTE) }).click()
  await expect(paneShowing(page, PALETTE).getByRole("textbox", { name: "Chat input" })).toBeVisible()
  await page.getByRole("tab", { name: new RegExp(RAIL) }).click()
  await expect(paneShowing(page, RAIL).getByRole("textbox", { name: "Chat input" })).toHaveText(DRAFT)

  await page.setViewportSize({ width: 1440, height: 900 })
  await expect(panes(page)).toHaveCount(3)
  await expect(page.locator("[data-pane-folded=true]")).toHaveCount(0)
  for (const width of await widths(page)) expect(width).toBeGreaterThanOrEqual(PANE_MIN_WIDTH - 1)
  await expect(paneShowing(page, RAIL).getByRole("textbox", { name: "Chat input" })).toHaveText(DRAFT)
})

test("regression: narrowing a split window below 768px and back keeps the focused session on screen with its selected draft words, and leaves the other session's draft alone", async ({ page }) => {
  await threeColumns(page)
  await paneShowing(page, PALETTE).getByRole("textbox", { name: "Chat input" }).click()
  await page.keyboard.insertText("belongs to the palette session")
  const composer = page.getByRole("textbox", { name: "Chat input" }).filter({ visible: true })
  await paneShowing(page, RAIL).getByRole("textbox", { name: "Chat input" }).click()
  await page.keyboard.insertText(DRAFT)
  for (let step = 0; step < 4; step += 1) await page.keyboard.press("Shift+ArrowLeft")

  await page.setViewportSize({ width: 767, height: 900 })
  await expect(panes(page)).toHaveCount(1)
  await expect(page).toHaveURL(new RegExp(`/chat/${chatIds.get(RAIL)}$`))
  await expect(composer).toHaveText(DRAFT)
  await expect(composer).toBeFocused()
  expect(await page.evaluate(() => window.getSelection()?.toString())).toBe("fold")

  await page.setViewportSize({ width: 1440, height: 900 })
  await expect(panes(page)).toHaveCount(3)
  const rail = paneShowing(page, RAIL).getByRole("textbox", { name: "Chat input" })
  await expect(rail).toHaveText(DRAFT)
  await expect(rail).toBeFocused()
  expect(await page.evaluate(() => window.getSelection()?.toString())).toBe("fold")
  await expect(paneShowing(page, PALETTE).getByRole("textbox", { name: "Chat input" })).toHaveText("belongs to the palette session")
})

test("a terminal keeps its scrollback when its pane folds into tabs and unfolds again", async ({ page }) => {
  await threeColumns(page)
  const inspector = page.getByRole("region", { name: "Inspector" })
  await inspector.getByRole("tab", { name: "Terminal" }).click()
  await inspector.getByRole("button", { name: "New terminal" }).click()
  const terminal = page.locator(".kanna-terminal").filter({ visible: true })
  await expect(terminal.locator(".xterm-rows")).toHaveCount(1)
  await terminal.click()
  await page.keyboard.type("echo FOLD_$((40+2))")
  await page.keyboard.press("Enter")
  await expect(terminal.locator(".xterm-rows")).toContainText("FOLD_42")

  await page.setViewportSize({ width: 900, height: 900 })
  await expect(panes(page)).toHaveCount(1)
  await page.getByRole("tab", { name: /^Terminal/ }).first().click()
  await expect(page.locator(".kanna-terminal").filter({ visible: true }).locator(".xterm-rows")).toContainText("FOLD_42")

  await page.setViewportSize({ width: 1440, height: 900 })
  await expect.poll(async () => await panes(page).count()).toBeGreaterThan(1)
  await expect(page.locator(".kanna-terminal").filter({ visible: true }).locator(".xterm-rows")).toContainText("FOLD_42")
})

test("a tab dragged within its strip reorders without splitting or merging, and Alt+Shift+Arrow moves the focused tab", async ({ page }) => {
  if (!boot) throw new Error("boot failed")
  await page.setViewportSize({ width: 1440, height: 900 })
  await page.goto(`${boot.baseUrl}/chat/${chatIds.get(RAIL)}`)
  await expect(page.getByRole("heading", { level: 2, name: RAIL, exact: true })).toBeVisible()
  await openRail(page, PALETTE)
  await openRail(page, RECONNECT)
  const order = async () => await page.locator("[role=tab][data-tab-id]").evaluateAll((tabs) => tabs.map((tab) => tab.textContent?.trim() ?? ""))
  await expect.poll(order).toEqual([RAIL, PALETTE, RECONNECT].map((title) => expect.stringContaining(title.slice(0, 12))))

  const first = await page.getByRole("tab", { name: new RegExp(RAIL) }).boundingBox()
  const last = await page.getByRole("tab", { name: new RegExp(RECONNECT) }).boundingBox()
  if (!first || !last) throw new Error("no tab geometry")
  await page.mouse.move(first.x + first.width / 2, first.y + first.height / 2)
  await page.mouse.down()
  await page.mouse.move(first.x + first.width / 2 + 10, first.y + first.height / 2, { steps: 3 })
  await page.mouse.move(last.x + last.width * 0.75, last.y + last.height / 2, { steps: 12 })
  await page.mouse.up()
  await expect(panes(page)).toHaveCount(1)
  await expect.poll(order).toEqual([PALETTE, RECONNECT, RAIL].map((title) => expect.stringContaining(title.slice(0, 12))))

  const tab = page.getByRole("tab", { name: new RegExp(RAIL) })
  await tab.focus()
  await page.keyboard.press("Alt+Shift+ArrowLeft")
  await expect.poll(order).toEqual([PALETTE, RAIL, RECONNECT].map((title) => expect.stringContaining(title.slice(0, 12))))
  await expect.poll(() => page.evaluate(() => document.activeElement?.closest("[data-tab-id]")?.textContent ?? "")).toContain(RAIL.slice(0, 12))
  await page.keyboard.press("Alt+Shift+ArrowLeft")
  await page.keyboard.press("Alt+Shift+ArrowLeft")
  await expect.poll(order).toEqual([RAIL, PALETTE, RECONNECT].map((title) => expect.stringContaining(title.slice(0, 12))))
  await expect(panes(page)).toHaveCount(1)
})

function inspector(page: Page) {
  return page.getByRole("region", { name: "Inspector" })
}

function onScreenWithin(element: Element, container: string) {
  const box = element.getBoundingClientRect()
  const host = element.closest(container)?.getBoundingClientRect()
  const top = document.elementFromPoint(box.left + box.width / 2, box.top + box.height / 2)
  return {
    label: element.textContent?.trim() ?? "",
    whole: host !== undefined && box.left >= host.left - 0.5 && box.right <= host.right + 0.5 && box.top >= host.top - 0.5 && box.bottom <= host.bottom + 0.5,
    hit: top !== null && (element === top || element.contains(top)),
    clipped: element instanceof HTMLElement && element.scrollWidth > element.clientWidth + 1,
  }
}

test("at the 360 px minimum the Inspector shows all five sections without scrolling, keeps the selected one whole, and reaches Context by keyboard", async ({ page }) => {
  await threeColumns(page)
  const box = await inspector(page).boundingBox()
  expect(Math.round(box?.width ?? 0)).toBeLessThan(420)
  const tabs = inspector(page).getByRole("tab")
  await expect(tabs).toHaveText(["Changes", "Terminal", "Activity", "Artifacts", "Context"])
  for (const tab of await tabs.all()) {
    expect(await tab.evaluate(onScreenWithin, "[role=tablist]")).toEqual({ label: await tab.innerText(), whole: true, hit: true, clipped: false })
  }
  await inspector(page).locator("[role=tab][aria-selected=true]").focus()
  await page.keyboard.press("Home")
  for (let step = 0; step < 4; step += 1) await page.keyboard.press("ArrowRight")
  const context = inspector(page).getByRole("tab", { name: "Context" })
  await expect(context).toHaveAttribute("aria-selected", "true")
  await expect(context).toBeFocused()
  expect(await context.evaluate(onScreenWithin, "[role=tablist]")).toEqual({ label: "Context", whole: true, hit: true, clipped: false })
})

test("on a touch screen at the 360 px minimum each Inspector section opens with a tap", async ({ browser }) => {
  const context = await browser.newContext({ viewport: { width: 1440, height: 900 }, hasTouch: true })
  const page = await context.newPage()
  await threeColumns(page)
  for (const name of ["Context", "Artifacts", "Activity", "Terminal", "Changes"]) {
    const tab = inspector(page).getByRole("tab", { name })
    await tab.tap()
    await expect(tab).toHaveAttribute("aria-selected", "true")
  }
  await context.close()
})

test("at the 360 px minimum the checkout label, commit fields and commit button sit on screen below the file list without scrolling or covering it", async ({ page }) => {
  test.fail(process.platform === "linux", "known bug on Linux: the checkout label is clipped at 360 px")
  await threeColumns(page)
  await inspector(page).getByRole("tab", { name: "Changes" }).click()
  await inspector(page).getByRole("tabpanel").getByRole("button", { name: "Changes", exact: true }).click()
  await expect(inspector(page).getByText("rail.ts", { exact: true })).toBeVisible()
  const footer = inspector(page).locator("[data-commit-footer]")
  const fields = [
    footer.getByPlaceholder("Commit message (override)"),
    footer.getByPlaceholder("Description"),
    footer.getByRole("button").first(),
  ]
  for (const field of fields) {
    const seen = await field.evaluate(onScreenWithin, "[role=region][aria-label=Inspector]")
    expect({ ...seen, label: "" }).toEqual({ label: "", whole: true, hit: true, clipped: false })
  }
  const checkout = inspector(page).getByRole("tabpanel", { name: "Changes" }).getByText("main checkout")
  await expect(checkout).toBeVisible()
  const label = await inspector(page).locator("[role=tabpanel]").evaluate((panel) => {
    const row = [...panel.querySelectorAll("*")].find((node) => node.children.length > 0 && node.textContent?.includes("main checkout") && node.textContent.includes("kanna-app"))
    return row instanceof HTMLElement ? { clipped: row.scrollWidth > row.clientWidth + 1, text: row.textContent?.trim() ?? "" } : null
  })
  expect(label).toEqual({ clipped: false, text: expect.stringContaining("kanna-app") })
  const rows = await inspector(page).locator("[class*='group/header']").evaluateAll((nodes) => nodes.map((node) => Math.round(node.getBoundingClientRect().bottom)))
  const footerTop = Math.round((await footer.boundingBox())?.y ?? 0)
  for (const bottom of rows) expect(bottom).toBeLessThanOrEqual(footerTop + 1)
  await footer.getByPlaceholder("Commit message (override)").fill("fixture: rail")
  await expect(footer.getByRole("button").first()).toBeEnabled()
})

for (const zoom of [
  { percent: 150, viewport: { width: 960, height: 600 }, scale: 1.5 },
  { percent: 200, viewport: { width: 720, height: 450 }, scale: 2 },
]) {
  test(`at the reflow a ${zoom.percent}% zoom of a 1440 x 900 window produces (${zoom.viewport.width} x ${zoom.viewport.height} CSS px at pixel ratio ${zoom.scale}) the three panes fold into tabs and every action stays reachable`, async ({ browser }) => {
    const context = await browser.newContext({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: zoom.scale })
    const page = await context.newPage()
    await threeColumns(page)
    const tabs = await page.locator("[data-tab-id]").count()
    await page.setViewportSize(zoom.viewport)
    await expect.poll(async () => await panes(page).count()).toBeLessThan(3)
    for (const width of await widths(page)) expect(width).toBeGreaterThanOrEqual(Math.min(PANE_MIN_WIDTH, zoom.viewport.width) - 1)
    if (zoom.percent === 150) await expect(page.locator("[data-tab-id]")).toHaveCount(tabs)
    await expectPaneActionsReachable(page)
    await context.close()
  })
}
