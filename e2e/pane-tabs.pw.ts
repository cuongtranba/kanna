import { test, expect, type Page } from "@playwright/test"
import { bootKanna, type KannaBoot } from "./boot"
import { fixtureSessions, seedWorkspace } from "./workspace-fixture"
import { wsCommand } from "./ws-command"

let boot: KannaBoot | undefined
const chatIds: string[] = []
const [first, , , , second] = fixtureSessions(0)

test.beforeAll(async ({ browser }) => {
  boot = await bootKanna({ seed: async (home) => { await seedWorkspace(home, 0) } })
  const page = await browser.newPage()
  await page.goto(boot.baseUrl)
  await page.waitForSelector("[data-sidebar]", { state: "attached" })
  const imported = JSON.parse(await wsCommand(page, "import", { type: "sessions.importClaudeSession", sessionIds: [first?.id, second?.id] }))
  for (const result of imported.result?.results ?? []) if (typeof result.chatId === "string") chatIds.push(result.chatId)
  await page.close()
  if (chatIds.length !== 2) throw new Error(`import failed: ${JSON.stringify(imported)}`)
})

test.afterAll(async () => {
  await boot?.stop()
})

function panes(page: Page) {
  return page.locator("[data-pane-id]")
}

function tabNamed(page: Page, title: string) {
  return page.getByRole("tab", { name: new RegExp(title) })
}

async function expectSoleSession(page: Page, title: string) {
  await expect(panes(page)).toHaveCount(1)
  await expect(page.locator("[data-pane-tab-strip]")).toHaveCount(0)
  await expect(page.getByRole("tab")).toHaveCount(0)
  await expect(panes(page).getByRole("heading", { level: 2, name: title })).toBeVisible()
}

test("tabs cycle from the keyboard, split, resize from the keyboard, drag into another pane and close with Delete", async ({ page }) => {
  if (!boot || !first || !second) throw new Error("boot failed")
  await page.setViewportSize({ width: 1440, height: 900 })
  await page.goto(`${boot.baseUrl}/chat/${chatIds[0]}`)
  await expectSoleSession(page, first.title)
  await page.getByRole("region", { name: "Recent sessions" }).getByRole("button", { name: new RegExp(`^${second.title}`) }).click()
  await expect(page.getByRole("tab")).toHaveCount(2)
  await expect(tabNamed(page, second.title)).toHaveAttribute("aria-selected", "true")

  await page.keyboard.press("Meta+Control+j")
  await expect(tabNamed(page, first.title)).toHaveAttribute("aria-selected", "true")
  await page.keyboard.press("Meta+Control+k")
  await expect(tabNamed(page, second.title)).toHaveAttribute("aria-selected", "true")

  await page.getByRole("button", { name: "Split right" }).click()
  await expect(panes(page)).toHaveCount(2)
  const handle = page.getByRole("separator", { name: "Resize columns" })
  const leftPane = panes(page).first()
  const widthBefore = (await leftPane.boundingBox())?.width ?? 0
  await handle.focus()
  for (let step = 0; step < 5; step += 1) await page.keyboard.press("ArrowLeft")
  await expect.poll(async () => (await leftPane.boundingBox())?.width ?? 0).toBeLessThan(widthBefore - 40)
  const narrowed = (await leftPane.boundingBox())?.width ?? 0
  for (let step = 0; step < 5; step += 1) await page.keyboard.press("ArrowRight")
  await expect.poll(async () => (await leftPane.boundingBox())?.width ?? 0).toBeGreaterThan(narrowed + 40)

  const moving = panes(page).last().getByRole("tab")
  await expect(moving).toHaveCount(1)
  const movingName = (await moving.textContent()) ?? ""
  const from = await moving.boundingBox()
  const target = await leftPane.boundingBox()
  if (!from || !target) throw new Error("no geometry")
  await page.mouse.move(from.x + from.width / 2, from.y + from.height / 2)
  await page.mouse.down()
  await page.mouse.move(from.x + from.width / 2 - 20, from.y + from.height / 2, { steps: 4 })
  await page.mouse.move(target.x + target.width / 2, target.y + target.height / 2, { steps: 12 })
  await page.mouse.up()
  await expect(panes(page)).toHaveCount(1)
  await expect(page.getByRole("tab")).toHaveCount(2)
  await expect(page.getByRole("tab", { name: movingName.trim() })).toBeVisible()

  const closing = tabNamed(page, first.title)
  await closing.focus()
  await page.keyboard.press("Delete")
  await expectSoleSession(page, second.title)
  await expect(panes(page).getByRole("heading", { level: 2, name: first.title })).toHaveCount(0)
})


test("with a page and one session open, the session header holds the tab switcher in place of a tab row, and it switches tabs and splits from the keyboard", async ({ page }) => {
  if (!boot || !first) throw new Error("boot failed")
  await page.setViewportSize({ width: 1001, height: 800 })
  await page.goto(boot.baseUrl)
  await expect(page.getByRole("heading", { level: 1 }).first()).toBeVisible()
  await page.goto(`${boot.baseUrl}/chat/${chatIds[0]}`)
  await expect(panes(page).getByRole("heading", { level: 2, name: first.title })).toBeVisible()
  await expect(page.locator("[data-pane-tab-strip]")).toHaveCount(0)
  const header = page.locator("header").filter({ has: page.getByRole("navigation", { name: "Breadcrumb" }) }).filter({ visible: true })
  await expect(header).toHaveCount(1)
  const pane = await panes(page).first().boundingBox()
  const top = await header.boundingBox()
  expect(top && pane ? top.y - pane.y : Number.NaN).toBeLessThan(1)
  const switcher = header.getByRole("button", { name: "Switch tab, 2 open" })
  await switcher.focus()
  await page.keyboard.press("Enter")
  const open = page.getByRole("navigation", { name: "Open tabs" })
  const rows = open.locator("[data-tab-id]")
  await expect(rows).toHaveCount(2)
  await expect(rows.nth(1)).toHaveText(first.title)
  await expect(rows.nth(1)).toHaveAttribute("aria-current", "page")
  await rows.nth(0).focus()
  await page.keyboard.press("Enter")
  await expect(panes(page).getByRole("heading", { level: 2, name: first.title })).toBeHidden()
  await expect(open).toBeHidden()
  await page.getByRole("button", { name: "Switch tab, 2 open" }).filter({ visible: true }).focus()
  await page.keyboard.press("Enter")
  await open.getByRole("button", { name: first.title, exact: true }).focus()
  await page.keyboard.press("Enter")
  await expect(panes(page).getByRole("heading", { level: 2, name: first.title })).toBeVisible()
  await expect(open).toBeHidden()
  await switcher.focus()
  await page.keyboard.press("Enter")
  await expect(open).toBeVisible()
  await page.getByRole("group", { name: "Split this pane" }).getByRole("button", { name: "Split right" }).focus()
  await page.keyboard.press("Enter")
  await expect(panes(page)).toHaveCount(2)
  await expect(page.locator("[data-pane-tab-strip]")).toHaveCount(2)
  await expect(page.getByRole("button", { name: /^Switch tab/ })).toHaveCount(0)
})
