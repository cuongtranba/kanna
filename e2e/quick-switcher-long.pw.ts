import { test, expect, type Page } from "@playwright/test"
import { bootKanna, type KannaBoot } from "./boot"
import { fixtureSessions, seedWorkspace } from "./workspace-fixture"
import { wsCommand } from "./ws-command"

const BULK = 240
const SESSIONS = fixtureSessions(BULK)

let boot: KannaBoot | undefined

test.beforeAll(async ({ browser }) => {
  boot = await bootKanna({ seed: async (home) => { await seedWorkspace(home, BULK) } })
  const page = await browser.newPage()
  await page.goto(boot.baseUrl)
  await page.waitForSelector("[data-sidebar]", { state: "attached" })
  const imported = JSON.parse(await wsCommand(page, "import", { type: "sessions.importClaudeSession", sessionIds: SESSIONS.map((session) => session.id) }))
  const results: Array<{ chatId?: string }> = imported.result?.results ?? []
  await page.close()
  if (results.filter((result) => typeof result.chatId === "string").length !== SESSIONS.length) throw new Error(`import failed: ${JSON.stringify(imported).slice(0, 400)}`)
})

test.afterAll(async () => {
  await boot?.stop()
})

async function highlighted(page: Page) {
  const search = page.getByRole("combobox")
  const activeId = await search.getAttribute("aria-activedescendant")
  const selected = page.getByRole("option", { selected: true })
  await expect(selected).toHaveCount(1)
  expect(await selected.getAttribute("id")).toBe(activeId)
  return selected
}

async function expectInsideList(page: Page) {
  const selected = await highlighted(page)
  const [row, list] = await Promise.all([selected.boundingBox(), page.getByRole("listbox").boundingBox()])
  if (!row || !list) throw new Error("missing layout boxes")
  expect(row.y).toBeGreaterThanOrEqual(list.y - 1)
  expect(row.y + row.height).toBeLessThanOrEqual(list.y + list.height + 1)
}

test("holding ArrowDown through a long result list keeps exactly one highlighted row, in view, and Enter opens that row", async ({ page }) => {
  if (!boot) throw new Error("boot failed")
  await page.setViewportSize({ width: 1440, height: 900 })
  await page.goto(boot.baseUrl)
  await page.waitForSelector("[data-sidebar]", { state: "attached" })
  await page.keyboard.press("ControlOrMeta+k")
  await expect(page.getByRole("combobox")).toBeFocused()
  await page.keyboard.type("Bulk task")
  const options = page.getByRole("option")
  await expect(options.first()).toContainText("Bulk task")
  const count = await options.count()
  expect(count).toBeGreaterThan(20)

  for (let step = 0; step < count + 15; step += 1) await page.keyboard.press("ArrowDown", { delay: 0 })
  await expectInsideList(page)
  const atBottom = (await (await highlighted(page)).textContent()) ?? ""

  for (let step = 0; step < 25; step += 1) await page.keyboard.press("ArrowUp", { delay: 0 })
  await expectInsideList(page)
  const target = await highlighted(page)
  const targetTitle = ((await target.textContent()) ?? "").match(/Bulk task \d{3}/)?.[0] ?? ""
  expect(targetTitle).not.toBe("")
  expect(atBottom).not.toContain(targetTitle)

  await page.keyboard.press("Enter")
  await expect(page).toHaveURL(/\/chat\//)
  await expect(page.getByRole("heading", { level: 2, name: targetTitle })).toBeVisible()
})

test("the automatic first result stays unpainted like the reference until the keyboard moves the highlight, and every moved highlight is painted", async ({ page }) => {
  if (!boot) throw new Error("boot failed")
  await page.setViewportSize({ width: 1440, height: 900 })
  await page.goto(boot.baseUrl)
  await page.waitForSelector("[data-sidebar]", { state: "attached" })
  await page.keyboard.press("ControlOrMeta+k")
  await expect(page.getByRole("combobox")).toBeFocused()
  await page.keyboard.type("Bulk task")
  const paint = async () => (await highlighted(page)).evaluate((row) => getComputedStyle(row).backgroundColor)
  await expect(page.getByRole("option").first()).toHaveAttribute("aria-selected", "true")
  expect(await paint()).toBe("rgba(0, 0, 0, 0)")

  await page.keyboard.press("ArrowDown")
  await expect(page.getByRole("option").nth(1)).toHaveAttribute("aria-selected", "true")
  await expect.poll(paint).not.toBe("rgba(0, 0, 0, 0)")
  await page.keyboard.press("ArrowUp")
  await expect(page.getByRole("option").first()).toHaveAttribute("aria-selected", "true")
  await expect.poll(paint).not.toBe("rgba(0, 0, 0, 0)")

  await page.keyboard.type(" 0")
  await expect(page.getByRole("option").first()).toHaveAttribute("aria-selected", "true")
  await expect.poll(paint).toBe("rgba(0, 0, 0, 0)")
})
