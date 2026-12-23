import { mkdir, writeFile } from "node:fs/promises"
import { join } from "node:path"
import { test, expect, type Page, type WebSocketRoute } from "@playwright/test"
import AxeBuilder from "@axe-core/playwright"
import { bootKanna, type KannaBoot } from "#e2e/boot.ts"
import { LONG_SESSION_ID, seedLongSession } from "#e2e/perf/long-session-fixture.ts"
import { wsCommand } from "#e2e/ws-command.ts"

const SKILL_COUNT = 20
const SLASH_MENU = "[data-kanna-typeahead-menu='slash']"
const LONG_HINT_SKILLS = ["longhint-fixture-alpha", "longhint-fixture-beta"]
const LONG_HINT = "<report-name> daily|weekly|monthly <recipients> · preview · send <id> --format markdown|html"
const CRON_HINT = "<instruction> inline|spawn <schedule> · list · remove <id>"

let boot: KannaBoot | undefined

async function seedSkills(kannaHome: string): Promise<void> {
  for (let i = 0; i < SKILL_COUNT; i++) {
    const name = `picker-skill-${String(i).padStart(2, "0")}`
    const dir = join(kannaHome, ".claude", "skills", name)
    await mkdir(dir, { recursive: true })
    await writeFile(join(dir, "SKILL.md"), `---\nname: ${name}\ndescription: Picker fixture skill ${String(i)}\n---\n\nFixture.\n`)
  }
  for (const name of LONG_HINT_SKILLS) {
    const dir = join(kannaHome, ".claude", "skills", name)
    await mkdir(dir, { recursive: true })
    await writeFile(join(dir, "SKILL.md"), `---\nname: ${name}\ndescription: Long hint fixture skill\nargument-hint: ${LONG_HINT}\n---\n\nFixture.\n`)
  }
}

test.beforeAll(async () => {
  boot = await bootKanna({
    seed: async (home) => {
      await seedLongSession(home, 1)
      await seedSkills(home)
    },
  })
})

test.afterAll(async () => {
  await boot?.stop()
})

async function openChat(page: Page): Promise<void> {
  if (!boot) throw new Error("boot failed")
  await page.goto(boot.baseUrl)
  await page.waitForSelector("[data-sidebar]", { state: "attached" })
  const imported = JSON.parse(await wsCommand(page, "import", { type: "sessions.importClaudeSession", sessionIds: [LONG_SESSION_ID] }))
  const chatId = imported.result?.results?.[0]?.chatId
  if (typeof chatId !== "string") throw new Error(`import failed: ${JSON.stringify(imported)}`)
  await page.goto(`${boot.baseUrl}/chat/${chatId}`)
}

function selectedRowIsVisible(page: Page): Promise<boolean> {
  return page.evaluate((selector) => {
    const menu = document.querySelector(selector)
    const row = menu?.querySelector("[aria-selected='true']")
    if (!menu || !row) return false
    const menuBox = menu.getBoundingClientRect()
    const rowBox = row.getBoundingClientRect()
    return rowBox.top >= menuBox.top - 1 && rowBox.bottom <= menuBox.bottom + 1
  }, SLASH_MENU)
}

test("arrow keys scroll the / picker so the highlighted command stays visible", async ({ page }) => {
  await openChat(page)
  const editor = page.locator("[contenteditable='true']").first()
  await editor.click()
  await page.keyboard.type("/picker-skill")

  const menu = page.locator(SLASH_MENU)
  await expect(menu.getByRole("option")).toHaveCount(SKILL_COUNT, { timeout: 30_000 })
  expect(await menu.evaluate((el) => el.scrollHeight > el.clientHeight)).toBe(true)

  for (let i = 1; i < SKILL_COUNT; i++) {
    await page.keyboard.press("ArrowDown")
    await expect(menu.getByRole("option").nth(i)).toHaveAttribute("aria-selected", "true")
    expect(await selectedRowIsVisible(page), `row ${String(i)} is scrolled out of view`).toBe(true)
  }

  await page.keyboard.press("ArrowUp")
  await page.keyboard.press("ArrowDown")
  await page.keyboard.press("ArrowDown")
  await expect(menu.getByRole("option").first()).toHaveAttribute("aria-selected", "true")
  expect(await selectedRowIsVisible(page), "wrapping to the first row leaves it out of view").toBe(true)
})

async function expectHighlighted(page: Page, command: string): Promise<void> {
  await expect(page.locator(SLASH_MENU).locator("[aria-selected='true']").getByText(/^\/picker-skill/)).toHaveText(command)
}

test("a command list that refreshes while you arrow through the / picker keeps the highlight on the same command, and Enter inserts exactly that one", async ({ page }) => {
  let client: WebSocketRoute | undefined
  let latestCommands: string | undefined
  const sentCommands: string[] = []
  await page.routeWebSocket(/\/ws$/, (socket) => {
    client = socket
    const server = socket.connectToServer()
    socket.onMessage((message) => {
      const envelope = JSON.parse(String(message))
      if (envelope.type === "command") sentCommands.push(envelope.command?.type)
      server.send(message)
    })
    server.onMessage((message) => {
      if (String(message).includes('"project-commands"')) latestCommands = String(message)
      socket.send(message)
    })
  })
  await openChat(page)
  await page.locator("[contenteditable='true']").first().click()
  await page.keyboard.type("/picker-skill")
  const menu = page.locator(SLASH_MENU)
  await expect(menu.getByRole("option")).toHaveCount(SKILL_COUNT, { timeout: 30_000 })
  for (let i = 1; i <= 5; i++) {
    await page.keyboard.press("ArrowDown")
    await expect(menu.getByRole("option").nth(i)).toHaveAttribute("aria-selected", "true")
  }
  await expectHighlighted(page, "/picker-skill-05")

  const envelope = JSON.parse(latestCommands ?? "null")
  const commands = envelope.snapshot.data.commands
  const fixtureSkill = commands.find((command: { name: string }) => command.name === "picker-skill-00")
  commands.push({ ...fixtureSkill, name: "picker-skill-00-late", description: "Late fixture skill" })
  client?.send(JSON.stringify(envelope))

  await expect(menu.getByRole("option")).toHaveCount(SKILL_COUNT + 1)
  await expect(menu.getByRole("option").nth(1)).toContainText("/picker-skill-00-late")
  await expectHighlighted(page, "/picker-skill-05")
  expect(await selectedRowIsVisible(page)).toBe(true)

  await page.keyboard.press("ArrowDown")
  await expectHighlighted(page, "/picker-skill-06")
  await page.keyboard.press("Enter")
  await expect(menu).toHaveCount(0)
  await expect(page.locator("[contenteditable='true']").first()).toHaveText(/^\/picker-skill-06\s$/)
  expect(sentCommands).not.toContain("chat.send")
})

test("typing more of the query puts the highlight back on the first match, and the editor catching up with that typing later never moves it", async ({ page }) => {
  await openChat(page)
  await page.locator("[contenteditable='true']").first().click()
  await page.keyboard.type("/picker-skill-0")
  const menu = page.locator(SLASH_MENU)
  await expect(menu.getByRole("option")).toHaveCount(10, { timeout: 30_000 })
  for (let i = 1; i <= 3; i++) {
    await page.keyboard.press("ArrowDown")
    await expect(menu.getByRole("option").nth(i)).toHaveAttribute("aria-selected", "true")
  }

  const highlightedBeforeTheEditorCaughtUp = await page.evaluate(async (selector) => {
    const settle = async () => { for (let i = 0; i < 20; i++) await Promise.resolve() }
    const editor = document.querySelector("[contenteditable='true']")
    if (!(editor instanceof HTMLElement)) throw new Error("no editor")
    document.execCommand("delete")
    await settle()
    for (let i = 0; i < 2; i++) {
      editor.dispatchEvent(new KeyboardEvent("keydown", { key: "ArrowDown", code: "ArrowDown", bubbles: true, cancelable: true }))
      await settle()
    }
    return document.querySelector(selector)?.querySelector("[aria-selected='true']")?.textContent ?? ""
  }, SLASH_MENU)

  expect(highlightedBeforeTheEditorCaughtUp).toContain("/picker-skill-02")
  await expect(menu.getByRole("option")).toHaveCount(SKILL_COUNT)
  await page.keyboard.press("ArrowDown")
  await expectHighlighted(page, "/picker-skill-03")
  await page.keyboard.press("ArrowUp")
  await page.keyboard.press("ArrowUp")
  await page.keyboard.press("ArrowUp")
  await page.keyboard.press("ArrowUp")
  await expectHighlighted(page, "/picker-skill-19")
})

test("a query typed through an input method filters the / picker while it is composed, and Enter after it is committed inserts the first match", async ({ page }) => {
  await openChat(page)
  const editor = page.locator("[contenteditable='true']").first()
  await editor.click()
  await page.keyboard.type("/")
  const cdp = await page.context().newCDPSession(page)
  const composed = "picker-skill-1"
  for (let length = 1; length <= composed.length; length++) {
    const text = composed.slice(0, length)
    await cdp.send("Input.imeSetComposition", { text, selectionStart: text.length, selectionEnd: text.length })
  }
  const menu = page.locator(SLASH_MENU)
  await cdp.send("Input.insertText", { text: composed })
  await expect(menu.getByRole("option")).toHaveCount(10, { timeout: 30_000 })
  await expectHighlighted(page, "/picker-skill-10")
  await page.keyboard.press("ArrowDown")
  await expectHighlighted(page, "/picker-skill-11")
  await page.keyboard.press("Enter")
  await expect(menu).toHaveCount(0)
  await expect(editor).toHaveText(/^\/picker-skill-11\s$/)
})

test("the composer announces no listbox while the / picker is closed, empty or dismissed, and while it shows commands exactly one named listbox whose highlighted option the editor points at", async ({ page }) => {
  await openChat(page)
  const editor = page.locator("[contenteditable='true']").first()
  await editor.click()
  const listboxes = page.getByRole("listbox")
  await expect(listboxes).toHaveCount(0)

  await page.keyboard.type("/picker-skill")
  const picker = page.getByRole("listbox", { name: "Slash commands" })
  await expect(picker.getByRole("option")).toHaveCount(SKILL_COUNT, { timeout: 30_000 })
  await expect(listboxes).toHaveCount(1)
  await page.keyboard.press("ArrowDown")
  const activeOption = await editor.evaluate((element) => document.getElementById(element.getAttribute("aria-activedescendant") ?? "")?.textContent ?? null)
  expect(activeOption).toContain("/picker-skill-01")
  await expect(picker.getByRole("option", { selected: true })).toContainText("/picker-skill-01")
  const scan = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"]).include(SLASH_MENU).analyze()
  expect(scan.violations.map((violation) => violation.id)).toEqual([])

  await page.keyboard.type("-zzqxv")
  await expect(listboxes).toHaveCount(0)

  await page.keyboard.press("ControlOrMeta+a")
  await page.keyboard.press("Backspace")
  await page.keyboard.type("/picker-skill")
  await expect(picker.getByRole("option")).toHaveCount(SKILL_COUNT)
  await page.keyboard.press("Escape")
  await expect(listboxes).toHaveCount(0)
  await expect(editor).toHaveText("/picker-skill")
})


interface SlashRowLayout {
  nameLines: number
  badge: { text: string; lines: number; clipped: boolean } | null
  hintLines: number
  hintOverflowsMenu: boolean
  rowOverflows: boolean
  menuOverflows: boolean
}

function slashRowLayout(page: Page, command: string, hint: string): Promise<SlashRowLayout> {
  return page.evaluate(({ selector, command, hint }) => {
    const menu = document.querySelector(selector)
    if (!menu) throw new Error("no / picker")
    const option = [...menu.querySelectorAll("[role='option']")].find((row) => [...row.querySelectorAll("span")].some((span) => span.textContent?.trim() === command))
    if (!option) throw new Error(`no option ${command}`)
    const spans = [...option.querySelectorAll("span")]
    const name = spans.find((span) => span.textContent?.trim() === command)
    const hintSpan = spans.find((span) => span.textContent?.trim() === hint)
    const badgeSpan = spans.find((span) => span.textContent?.trim() === "skill")
    if (!name || !hintSpan) throw new Error(`row ${command} lacks its name or hint`)
    const lines = (element: Element) => {
      const range = document.createRange()
      range.selectNodeContents(element)
      return new Set([...range.getClientRects()].filter((rect) => rect.width > 0).map((rect) => Math.round(rect.top))).size
    }
    const menuBox = menu.getBoundingClientRect()
    return {
      nameLines: lines(name),
      badge: badgeSpan ? { text: badgeSpan.textContent ?? "", lines: lines(badgeSpan), clipped: badgeSpan.scrollWidth > badgeSpan.clientWidth } : null,
      hintLines: lines(hintSpan),
      hintOverflowsMenu: hintSpan.getBoundingClientRect().right > menuBox.right + 0.5,
      rowOverflows: option.scrollWidth > option.clientWidth,
      menuOverflows: menu.scrollWidth > menu.clientWidth,
    }
  }, { selector: SLASH_MENU, command, hint })
}

const WHOLE_ROW = { nameLines: 1, hintLines: 1, hintOverflowsMenu: false, rowOverflows: false, menuOverflows: false }

test("at phone width a / picker row with a long argument hint keeps the command name and badge whole on one line and truncates the hint inside the menu, and arrow keys and Enter still pick the highlighted command", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 })
  await openChat(page)
  const editor = page.locator("[contenteditable='true']").first()
  await editor.click()
  const picker = page.getByRole("listbox", { name: "Slash commands" })

  await page.keyboard.type("/cron")
  await expect(picker.getByRole("option", { name: /^\/cron/ })).toHaveCount(1, { timeout: 30_000 })
  expect(await slashRowLayout(page, "/cron", CRON_HINT)).toEqual({ ...WHOLE_ROW, badge: null })
  await page.keyboard.press("Escape")
  await page.keyboard.press("ControlOrMeta+a")
  await page.keyboard.press("Backspace")

  await page.keyboard.type("/longhint-fixture")
  await expect(picker.getByRole("option")).toHaveCount(LONG_HINT_SKILLS.length, { timeout: 30_000 })
  for (const name of LONG_HINT_SKILLS) {
    expect(await slashRowLayout(page, `/${name}`, LONG_HINT), name).toEqual({ ...WHOLE_ROW, badge: { text: "skill", lines: 1, clipped: false } })
  }
  await expect(picker.getByRole("option", { selected: true })).toContainText("/longhint-fixture-alpha")
  await page.keyboard.press("ArrowDown")
  await expect(picker.getByRole("option", { selected: true })).toContainText("/longhint-fixture-beta")
  await page.keyboard.press("ArrowUp")
  await expect(picker.getByRole("option", { selected: true })).toContainText("/longhint-fixture-alpha")
  await page.keyboard.press("ArrowDown")
  await page.keyboard.press("Enter")
  await expect(picker).toHaveCount(0)
  await expect(editor).toHaveText(/^\/longhint-fixture-beta\s$/)
})
