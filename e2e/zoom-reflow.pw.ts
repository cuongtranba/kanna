import { test, expect, type Browser, type Locator, type Page } from "@playwright/test"
import { bootKanna, type KannaBoot } from "#e2e/boot.ts"
import { fixtureSessions, seedWorkspace } from "#e2e/workspace-fixture.ts"
import { wsCommand } from "#e2e/ws-command.ts"

let boot: KannaBoot | undefined
let chatId = ""

test.beforeAll(async ({ browser }) => {
  boot = await bootKanna({ seed: async (home) => { await seedWorkspace(home, 0) } })
  const page = await browser.newPage()
  await page.goto(boot.baseUrl)
  await page.waitForSelector("[data-sidebar]", { state: "attached" })
  const imported = JSON.parse(await wsCommand(page, "import", { type: "sessions.importClaudeSession", sessionIds: fixtureSessions(0).map((session) => session.id) }))
  chatId = imported.result?.results?.[0]?.chatId ?? ""
  await page.close()
  if (!chatId) throw new Error(`import failed: ${JSON.stringify(imported)}`)
})

test.afterAll(async () => {
  await boot?.stop()
})

async function openPage(browser: Browser, viewport: { width: number; height: number }, touch: boolean, path: string, deviceScaleFactor = 1): Promise<Page> {
  if (!boot) throw new Error("boot failed")
  const context = await browser.newContext({ viewport, isMobile: touch, hasTouch: touch, deviceScaleFactor })
  const page = await context.newPage()
  await page.goto(boot.baseUrl + path)
  return page
}

async function expectReachableWithin(buttons: Locator, bounds: { left: number; right: number }) {
  const all = await buttons.filter({ visible: true }).all()
  expect(all.length).toBeGreaterThan(0)
  for (const button of all) {
    await button.scrollIntoViewIfNeeded()
    const name = (await button.getAttribute("aria-label")) ?? (await button.innerText())
    const hit = await button.evaluate((element) => {
      const box = element.getBoundingClientRect()
      const top = document.elementFromPoint(box.left + box.width / 2, box.top + box.height / 2)
      return { left: box.left, right: box.right, hit: top !== null && (element === top || element.contains(top)) }
    })
    expect({ name, ...hit, inside: hit.left >= bounds.left - 1 && hit.right <= bounds.right + 1 }).toEqual({ name, ...hit, inside: true, hit: true })
  }
}

function chatButtons(page: Page): Locator {
  const composer = page.locator("form").filter({ has: page.getByRole("textbox", { name: "Session input" }) })
  return page.locator("[data-chat-navbar]").getByRole("button").or(composer.getByRole("button"))
}

async function smallTextFields(page: Page): Promise<string[]> {
  return await page.locator('input:not([type="checkbox"]):not([type="radio"]):not([type="range"]):not([type="hidden"]), textarea, select, [contenteditable="true"]').evaluateAll((fields) =>
    fields
      .filter((field) => field.getClientRects().length > 0)
      .filter((field) => Number.parseFloat(getComputedStyle(field).fontSize) < 16)
      .map((field) => `${field.getAttribute("aria-label") ?? field.getAttribute("placeholder") ?? field.tagName}: ${getComputedStyle(field).fontSize}`))
}

test("on a phone every field a user types into is at least 16 px, so iOS never zooms on focus, and the page allows pinch zoom", async ({ browser }) => {
  const page = await openPage(browser, { width: 390, height: 844 }, true, `/chat/${chatId}`)
  const small: string[] = []
  const pages: Array<[string, Locator]> = [
    [`/chat/${chatId}`, page.getByRole("textbox", { name: "Session input" })],
    ["/inbox", page.getByRole("group", { name: "Quick filter" })],
    ["/projects", page.getByRole("heading", { name: "Projects" }).first()],
  ]
  for (const [path, ready] of pages) {
    await page.goto(`${boot?.baseUrl}${path}`)
    await expect(ready).toBeVisible()
    small.push(...(await smallTextFields(page)).map((field) => `${path} ${field}`))
  }
  expect(small).toEqual([])
  expect(await page.locator('meta[name="viewport"]').getAttribute("content")).not.toMatch(/user-scalable=no|maximum-scale=1(?![0-9.])/)
  await page.context().close()
})

for (const shape of [
  { name: "a 320 px phone", viewport: { width: 320, height: 640 }, touch: true, scale: 1 },
  { name: "a 640 x 400 CSS viewport at pixel ratio 2, the reflow a 200% zoom of a 1280 x 800 window produces", viewport: { width: 640, height: 400 }, touch: false, scale: 2 },
]) {
  test(`at ${shape.name} every chat header and composer action is on screen and clickable`, async ({ browser }) => {
    const page = await openPage(browser, shape.viewport, shape.touch, `/chat/${chatId}`, shape.scale)
    await expect(page.getByRole("textbox", { name: "Session input" })).toBeVisible()
    await page.getByRole("textbox", { name: "Session input" }).click()
    await page.keyboard.insertText("Draft about the rail")
    await expectReachableWithin(chatButtons(page), { left: 0, right: shape.viewport.width })
    await page.context().close()
  })
}

test("in a narrow split beside the Inspector every chat header and composer action stays inside its pane and clickable", async ({ browser }) => {
  const page = await openPage(browser, { width: 1024, height: 768 }, false, `/chat/${chatId}`)
  await page.getByRole("textbox", { name: "Session input" }).click()
  await page.keyboard.insertText("Draft about the rail")
  await page.keyboard.press("ControlOrMeta+b")
  await expect(page.getByRole("region", { name: "Inspector" })).toBeVisible()
  const chatPane = page.locator("[data-pane-id]").filter({ has: page.getByRole("textbox", { name: "Session input" }) })
  const box = await chatPane.boundingBox()
  if (!box) throw new Error("no chat pane")
  expect(box.width).toBeLessThan(700)
  const composerArea = page.locator("div").filter({ has: page.getByRole("textbox", { name: "Session input" }) }).filter({ has: page.getByRole("button", { name: "Add attachment" }) }).last()
  await expectReachableWithin(chatButtons(page).or(composerArea.getByRole("button")), { left: box.x, right: box.x + box.width })
  await page.context().close()
})

async function expectFullyShownInItsList(target: Locator) {
  const shown = await target.evaluate((element) => {
    let list = element.parentElement
    while (list && getComputedStyle(list).overflowY !== "auto") list = list.parentElement
    const box = element.getBoundingClientRect()
    const listBox = list?.getBoundingClientRect()
    const points = [[box.left + 3, box.top + 3], [box.right - 3, box.top + 3], [box.left + 3, box.bottom - 3], [box.right - 3, box.bottom - 3], [box.left + box.width / 2, box.top + box.height / 2]]
    return {
      insideList: listBox !== undefined && box.top >= listBox.top - 0.5 && box.bottom <= listBox.bottom + 0.5,
      everyPointHitsIt: points.every(([x, y]) => { const hit = document.elementFromPoint(x ?? 0, y ?? 0); return hit !== null && element.contains(hit) }),
    }
  })
  expect(shown).toEqual({ insideList: true, everyPointHitsIt: true })
}

function opacityAlongAncestors(control: Locator): Promise<number> {
  return control.evaluate((element) => { let opacity = 1; for (let node: Element | null = element; node; node = node.parentElement) opacity *= Number(getComputedStyle(node).opacity); return opacity })
}

test("at a 640 x 400 CSS viewport at pixel ratio 2, the 200% zoom reflow, tabbing to the last session in the rail shows the whole row and its Fork and Archive actions", async ({ browser }) => {
  const page = await openPage(browser, { width: 640, height: 400 }, false, `/chat/${chatId}`, 2)
  await expect(page.getByRole("textbox", { name: "Session input" })).toBeVisible()
  await page.getByRole("button", { name: "Open sidebar" }).filter({ visible: true }).first().click()
  const rail = page.locator("[data-sidebar]").filter({ visible: true })
  await expect.poll(async () => (await rail.boundingBox())?.x ?? -1).toBeGreaterThanOrEqual(0)
  const rows = rail.locator("[data-chat-id]")
  await expect(rows).toHaveCount(fixtureSessions(0).length)
  const lastRow = rows.last()

  await rows.first().locator("button").first().focus()
  for (let presses = 0; presses < 60 && !(await lastRow.evaluate((row) => row.contains(document.activeElement))); presses++) await page.keyboard.press("Tab")
  expect(await lastRow.evaluate((row) => row.contains(document.activeElement))).toBe(true)
  await expectFullyShownInItsList(lastRow)

  for (const name of [/^Fork session:/, /^Archive session:/]) {
    await page.keyboard.press("Tab")
    const action = lastRow.getByRole("button", { name })
    await expect(action).toBeFocused()
    await expect.poll(() => opacityAlongAncestors(action)).toBe(1)
    await expectFullyShownInItsList(action)
  }
  await page.context().close()
})
