import { test, expect, type Page } from "@playwright/test"
import { bootKanna, type KannaBoot } from "#e2e/boot.ts"
import { fixtureSessions, seedWorkspace } from "#e2e/workspace-fixture.ts"
import { wsCommand } from "#e2e/ws-command.ts"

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
  const search = page.getByRole("dialog").getByRole("combobox")
  const activeId = await search.getAttribute("aria-activedescendant")
  const selected = page.getByRole("dialog").getByRole("option", { selected: true })
  await expect(selected).toHaveCount(1)
  expect(await selected.getAttribute("id")).toBe(activeId)
  return selected
}

async function expectInsideList(page: Page) {
  const selected = await highlighted(page)
  const [row, list] = await Promise.all([selected.boundingBox(), page.getByRole("dialog").getByRole("listbox").boundingBox()])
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
  await expect(page.getByRole("dialog").getByRole("combobox")).toBeFocused()
  await page.keyboard.type("Bulk task")
  const options = page.getByRole("dialog").getByRole("option")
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

async function optionMarks(page: Page) {
  return await page.getByRole("dialog").getByRole("option").evaluateAll((rows) => {
    const channels = (color: string) => (color.match(/^rgba?\(([^)]+)\)$/)?.[1] ?? "").split(",").map((part) => Number.parseFloat(part))
    const luminance = (color: string) => {
      const [r = 0, g = 0, b = 0] = channels(color).map((value) => value / 255).map((value) => value <= 0.04045 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4)
      return 0.2126 * r + 0.7152 * g + 0.0722 * b
    }
    const surfaceOf = (element: Element) => {
      for (let node: Element | null = element; node; node = node.parentElement) {
        const color = getComputedStyle(node).backgroundColor
        if (channels(color)[3] !== 0 && color !== "transparent") return color
      }
      return "rgb(255, 255, 255)"
    }
    return {
      filled: rows.flatMap((row) => channels(getComputedStyle(row).backgroundColor)[3] === 0 ? [] : [row.id]),
      barred: rows.flatMap((row) => {
        const bar = getComputedStyle(row, "::before")
        if (bar.content === "none" || Number.parseFloat(bar.width) < 2 || Number.parseFloat(bar.height) < 12 || channels(bar.backgroundColor)[3] === 0) return []
        const [light, dark] = [luminance(bar.backgroundColor), luminance(surfaceOf(row.parentElement ?? row))].sort((a, b) => b - a)
        return [{ id: row.id, contrast: Math.round(((light + 0.05) / (dark + 0.05)) * 100) / 100 }]
      }),
    }
  })
}

async function expectMarkedIsAnnounced(page: Page) {
  const activeId = (await (await highlighted(page)).getAttribute("id")) ?? ""
  expect(activeId).not.toBe("")
  await expect.poll(async () => (await optionMarks(page)).barred.map((bar) => bar.id)).toEqual([activeId])
  const marks = await optionMarks(page)
  expect(marks.filled).toEqual([])
  expect(marks.barred[0]?.contrast ?? 0).toBeGreaterThanOrEqual(3)
  return activeId
}

async function openSwitcher(page: Page) {
  if (!boot) throw new Error("boot failed")
  await page.setViewportSize({ width: 1440, height: 900 })
  await page.goto(boot.baseUrl)
  await page.waitForSelector("[data-sidebar]", { state: "attached" })
  await page.mouse.move(0, 0)
  await page.keyboard.press("ControlOrMeta+k")
  await expect(page.getByRole("dialog").getByRole("combobox")).toBeFocused()
}

async function titleOfOption(page: Page, id: string) {
  return ((await page.locator(`[id="${id}"] .grid > span`).first().textContent()) ?? "").trim()
}

test("Enter pressed as soon as the switcher opens opens the first row, which is announced and marked by a bar of at least 3:1 contrast, with no row filled, before any key moves it", async ({ page }) => {
  await openSwitcher(page)
  const first = page.getByRole("dialog").getByRole("option").first()
  await expect(first).toHaveAttribute("data-result-kind", "session")
  const activeId = await expectMarkedIsAnnounced(page)
  expect(await first.getAttribute("id")).toBe(activeId)
  const title = await titleOfOption(page, activeId)
  expect(title).not.toBe("")
  await page.keyboard.press("Enter")
  await expect(page.getByRole("heading", { level: 2, name: title })).toBeVisible()
})

test("ArrowUp from the first row, ArrowDown back, a new query and the Archived scope always leave exactly the announced row marked by its bar and no row filled, and Enter opens that row", async ({ page }) => {
  await openSwitcher(page)
  await page.keyboard.type("Bulk task")
  const options = page.getByRole("dialog").getByRole("option")
  await expect(options.first()).toContainText("Bulk task")
  expect(await expectMarkedIsAnnounced(page)).toBe(await options.first().getAttribute("id"))

  await page.keyboard.press("ArrowUp")
  expect(await expectMarkedIsAnnounced(page)).toBe(await options.last().getAttribute("id"))
  await page.keyboard.press("ArrowDown")
  expect(await expectMarkedIsAnnounced(page)).toBe(await options.first().getAttribute("id"))
  await page.keyboard.press("ArrowDown")
  expect(await expectMarkedIsAnnounced(page)).toBe(await options.nth(1).getAttribute("id"))

  await page.keyboard.type(" 01")
  await expect(options.first()).toContainText("Bulk task 01")
  expect(await expectMarkedIsAnnounced(page)).toBe(await options.first().getAttribute("id"))

  const archivedToggle = page.getByRole("dialog").getByRole("button", { name: "Archived" })
  await archivedToggle.focus()
  await page.keyboard.press("Space")
  await expect(archivedToggle).toHaveAttribute("aria-pressed", "true")
  await expect(options).toHaveCount(0)
  await expect(page.getByRole("dialog").getByRole("combobox")).not.toHaveAttribute("aria-activedescendant", /./)
  await page.keyboard.press("Space")
  await expect(archivedToggle).toHaveAttribute("aria-pressed", "false")
  await page.getByRole("dialog").getByRole("combobox").focus()
  await expect(options.first()).toContainText("Bulk task 01")
  const activeId = await expectMarkedIsAnnounced(page)
  expect(activeId).toBe(await options.first().getAttribute("id"))

  const title = await titleOfOption(page, activeId)
  await page.keyboard.press("Enter")
  await expect(page.getByRole("heading", { level: 2, name: title })).toBeVisible()
})

test("clicking a row below the highlighted one opens the clicked row, not the highlighted one", async ({ page }) => {
  await openSwitcher(page)
  await page.keyboard.type("Bulk task")
  const target = page.getByRole("dialog").getByRole("option").nth(2)
  const id = (await target.getAttribute("id")) ?? ""
  const title = await titleOfOption(page, id)
  expect(title).not.toBe(await titleOfOption(page, (await page.getByRole("dialog").getByRole("option").first().getAttribute("id")) ?? ""))
  await target.click()
  await expect(page.getByRole("heading", { level: 2, name: title })).toBeVisible()
})
