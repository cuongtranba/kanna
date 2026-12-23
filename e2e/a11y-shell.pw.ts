import { test, expect, type Locator, type Page } from "@playwright/test"
import AxeBuilder from "@axe-core/playwright"
import { join } from "node:path"
import { bootKanna, type KannaBoot } from "#e2e/boot.ts"
import { DUPLICATE_TITLE, duplicateTitleSessions, fixtureSessions, seedWorkspace } from "#e2e/workspace-fixture.ts"
import { wsCommand } from "#e2e/ws-command.ts"

const WCAG_AA = ["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"]
const KNOWN_VIOLATIONS_ON_EVERY_PAGE: string[] = []

let boot: KannaBoot | undefined
let projectId = ""
let stackId = ""
const chatIdBySession = new Map<string, string>()

test.describe.configure({ mode: "serial" })

async function openProject(page: Page, home: string, relative: string): Promise<string> {
  const opened = JSON.parse(await wsCommand(page, `open-${relative}`, { type: "project.open", localPath: join(home, relative) }))
  return opened.result?.projectId ?? ""
}

test.beforeAll(async ({ browser }) => {
  boot = await bootKanna({ seed: async (home) => { await seedWorkspace(home, 0, Date.now(), duplicateTitleSessions()) } })
  const page = await browser.newPage()
  await page.goto(boot.baseUrl)
  await page.waitForSelector("[data-sidebar]", { state: "attached" })
  const sessionIds = [...fixtureSessions(0), ...duplicateTitleSessions()].map((session) => session.id)
  const imported = JSON.parse(await wsCommand(page, "import", { type: "sessions.importClaudeSession", sessionIds }))
  const results: Array<{ chatId?: string }> = imported.result?.results ?? []
  sessionIds.forEach((sessionId, index) => {
    const chatId = results[index]?.chatId
    if (typeof chatId === "string") chatIdBySession.set(sessionId, chatId)
  })
  projectId = await openProject(page, boot.kannaHome, "work/alpha/kanna-app")
  const beta = await openProject(page, boot.kannaHome, "work/beta/kanna-app")
  const created = JSON.parse(await wsCommand(page, "stack", { type: "stack.create", title: "Fixture platform stack", projectIds: [projectId, beta] }))
  stackId = created.result?.stackId ?? ""
  await page.close()
  if (!projectId || !stackId || chatIdBySession.size !== sessionIds.length) throw new Error("fixture setup failed")
})

test.afterAll(async () => {
  await boot?.stop()
})

function pages(): Array<[name: string, path: string]> {
  return [["Home", "/"], ["Projects", "/projects"], ["Automations", "/automations"], ["Project", `/projects/${projectId}`], ["Stack", `/stacks/${stackId}`]]
}

for (const scheme of ["light", "dark"] as const) {
  for (const width of [1440, 390]) {
    test(`the workspace pages pass WCAG 2.1 AA checks at ${width} px in ${scheme} mode`, async ({ page }) => {
      if (!boot) throw new Error("boot failed")
      await page.emulateMedia({ colorScheme: scheme })
      await page.setViewportSize({ width, height: 900 })
      await page.goto(`${boot.baseUrl}/projects`)
      await expect(page.getByRole("heading", { level: 1 })).toBeVisible()
      expect(await page.locator("html").evaluate((root) => root.classList.contains("dark"))).toBe(scheme === "dark")
      const failures: string[] = []
      for (const [name, path] of pages()) {
        await page.goto(`${boot.baseUrl}${path}`)
        await expect(page.getByRole("heading", { level: 1 })).toBeVisible()
        const { violations } = await new AxeBuilder({ page }).withTags(WCAG_AA).analyze()
        for (const violation of violations) failures.push(`${name}: ${violation.id} on ${violation.nodes.map((node) => node.target.join(" ")).join(", ")}`)
      }
      expect(failures).toEqual(pages().flatMap(([name]) => KNOWN_VIOLATIONS_ON_EVERY_PAGE.map((violation) => `${name}: ${violation}`)))
    })
  }
}

test("800 px is a phone: one header, drawer closes on Escape and gives focus back; 801 px docks the rail beside the page", async ({ page }) => {
  if (!boot) throw new Error("boot failed")
  await page.setViewportSize({ width: 800, height: 900 })
  await page.goto(`${boot.baseUrl}/projects`)
  const header = page.locator("header").filter({ has: page.getByRole("navigation", { name: "Breadcrumb" }) })
  await expect(header).toHaveCount(1)
  await expect(page.locator("[data-pane-tab-strip]")).toHaveCount(0)
  const menu = header.getByRole("button", { name: "Open sidebar" })
  await expect(page.locator("[data-active-destination]")).toHaveText("Projects")
  await expect(page.getByRole("tablist", { name: "Open tabs" })).toHaveCount(0)
  await expect(page.getByRole("button", { name: /^Switch tab, \d+ open$/ })).toHaveCount(0)
  const menuBox = await menu.boundingBox()
  expect(menuBox?.height ?? 0).toBeGreaterThanOrEqual(44)
  expect(menuBox?.width ?? 0).toBeGreaterThanOrEqual(44)
  await menu.click()
  const workspace = page.getByRole("navigation", { name: "Workspace" })
  await expect(workspace).toBeVisible()
  await page.keyboard.press("Escape")
  await expect(workspace).toBeHidden()
  await expect(menu).toBeFocused()

  await page.setViewportSize({ width: 801, height: 900 })
  await expect(page.getByRole("navigation", { name: "Workspace" })).toBeVisible()
  await expect(menu).toBeHidden()
  await expect(page.getByRole("button", { name: /^Switch tab, \d+ open$/ })).toHaveCount(0)
  await expect(page.locator("[data-active-destination]")).toHaveText("Projects")
})

interface DuplicateSession {
  key: "alphaA" | "beta" | "rallium" | "alphaB"
  owner: string
  sessionId: string
}

const DUPLICATES: readonly DuplicateSession[] = duplicateTitleSessions().map((session, index) => ({
  key: (["alphaA", "beta", "rallium", "alphaB"] as const)[index] ?? "alphaA",
  owner: session.project === "work/rallium" ? "rallium" : `kanna-app · ${session.project.split("/")[1]}`,
  sessionId: session.id,
}))
const TAG = /^#[0-9a-f]{4,}$/

function chatOf(sessionId: string | undefined): string {
  const chatId = sessionId ? chatIdBySession.get(sessionId) : undefined
  if (!chatId) throw new Error(`no chat for fixture session ${sessionId}`)
  return chatId
}

function duplicate(key: DuplicateSession["key"]): { chatId: string; owner: string } {
  const entry = DUPLICATES.find((candidate) => candidate.key === key)
  if (!entry) throw new Error(`no duplicate fixture ${key}`)
  return { chatId: chatOf(entry.sessionId), owner: entry.owner }
}

async function openChatWithRail(page: Page, width: number) {
  if (!boot) throw new Error("boot failed")
  await page.setViewportSize({ width, height: 900 })
  await page.goto(`${boot.baseUrl}/chat/${chatOf(fixtureSessions(0)[0]?.id)}`)
  await expect(page.getByRole("textbox", { name: "Chat input" })).toBeVisible()
  if (width <= 800) await page.getByRole("button", { name: "Open sidebar" }).first().click()
  const sidebar = page.locator("[data-sidebar]").filter({ visible: true }).filter({ has: page.getByRole("navigation", { name: "Workspace" }) })
  await expect(sidebar.getByText(DUPLICATE_TITLE)).toHaveCount(DUPLICATES.length)
  return sidebar
}

async function buttonNames(scope: Locator): Promise<string[]> {
  const snapshot = await scope.ariaSnapshot()
  return snapshot.split("\n").flatMap((line) => {
    const match = /^\s*- '?button(?: "((?:[^"\\]|\\.)*)")?/.exec(line)
    return match ? [match[1] ?? ""] : []
  })
}

async function shownTag(scope: Locator, chatId: string): Promise<string> {
  const tag = scope.locator(`[data-chat-id="${chatId}"]`).getByText(TAG)
  await expect(tag).toHaveCount(1)
  return (await tag.textContent()) ?? ""
}

function escaped(text: string): string {
  return text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")
}

for (const scheme of ["light", "dark"] as const) {
  for (const width of [1440, 390]) {
    test(`an open chat with duplicate session titles in its rail passes WCAG 2.1 AA checks at ${width} px in ${scheme} mode${width <= 800 ? " with the drawer open" : ""}`, async ({ page }) => {
      await page.emulateMedia({ colorScheme: scheme })
      await openChatWithRail(page, width)
      const { violations } = await new AxeBuilder({ page }).withTags(WCAG_AA).analyze()
      expect(violations.map((violation) => `${violation.id} on ${violation.nodes.map((node) => node.target.join(" ")).join(", ")}`)).toEqual([])
    })
  }
}

for (const width of [1440, 900, 390]) {
  test(`every rail button in an open chat at ${width} px has a name, and each Fork and Archive names the session and project of its own row`, async ({ page }) => {
    const sidebar = await openChatWithRail(page, width)
    const names = await buttonNames(sidebar)
    expect(names.filter((name) => name.trim() === "")).toEqual([])
    const actions = names.filter((name) => /^(Fork|Archive) chat: /.test(name))
    expect(actions.length).toBeGreaterThanOrEqual(2 * DUPLICATES.length)
    expect(new Set(actions).size).toBe(actions.length)
    for (const key of ["beta", "rallium"] as const) {
      const { chatId, owner } = duplicate(key)
      const row = sidebar.locator(`[data-chat-id="${chatId}"]`)
      await expect(row.getByText(TAG)).toHaveCount(0)
      for (const action of ["Fork", "Archive"]) {
        await expect(row.getByRole("button", { name: `${action} chat: ${DUPLICATE_TITLE} (${owner})`, exact: true })).toHaveCount(1)
      }
    }
  })
}

test("two sessions with one title in the same project show a short id tag on the row and in the names of their open, Fork and Archive buttons, in Sessions and By project, and the tag stays when the order changes", async ({ page }) => {
  const sidebar = await openChatWithRail(page, 1440)
  const alphaA = duplicate("alphaA")
  const alphaB = duplicate("alphaB")
  const tags = new Map<string, string>()
  for (const { chatId, owner } of [alphaA, alphaB]) {
    const tag = await shownTag(sidebar, chatId)
    expect(chatId.replaceAll("-", "").startsWith(tag.slice(1))).toBe(true)
    expect(tag.length).toBeLessThan(12)
    tags.set(chatId, tag)
    const row = sidebar.locator(`[data-chat-id="${chatId}"]`)
    await expect(row.getByRole("button", { name: new RegExp(`^${DUPLICATE_TITLE} ${escaped(tag)} ${owner}`) })).toHaveCount(1)
    for (const action of ["Fork", "Archive"]) {
      await expect(sidebar.getByRole("button", { name: `${action} chat: ${DUPLICATE_TITLE} ${tag} (${owner})`, exact: true })).toHaveCount(1)
      await expect(row.getByRole("button", { name: `${action} chat: ${DUPLICATE_TITLE} ${tag} (${owner})`, exact: true })).toHaveCount(1)
    }
  }
  expect(new Set(tags.values()).size).toBe(2)

  await wsCommand(page, "pin", { type: "chat.setPin", chatId: alphaA.chatId, pinned: true })
  await expect(sidebar.getByRole("region", { name: "Pinned sessions" }).locator(`[data-chat-id="${alphaA.chatId}"]`)).toHaveCount(1)
  for (const { chatId } of [alphaA, alphaB]) expect(await shownTag(sidebar, chatId)).toBe(tags.get(chatId))
  await wsCommand(page, "unpin", { type: "chat.setPin", chatId: alphaA.chatId, pinned: false })
  await expect(sidebar.getByRole("region", { name: "Pinned sessions" })).toHaveCount(0)

  await sidebar.getByRole("group", { name: "Sidebar view" }).getByRole("button", { name: "By project" }).click()
  await expect(sidebar.getByRole("region", { name: "Recent sessions" })).toHaveCount(0)
  for (const { chatId, owner } of [alphaA, alphaB]) {
    const tag = tags.get(chatId) ?? ""
    expect(await shownTag(sidebar, chatId)).toBe(tag)
    const row = sidebar.locator(`[data-chat-id="${chatId}"]`)
    expect(await row.getByText(owner, { exact: true }).evaluate((element) => element.getBoundingClientRect().width)).toBeLessThanOrEqual(1)
    await expect(row.getByRole("button", { name: new RegExp(`^${DUPLICATE_TITLE} ${escaped(tag)} ${owner}`) })).toHaveCount(1)
    for (const action of ["Fork", "Archive"]) {
      await expect(sidebar.getByRole("button", { name: `${action} chat: ${DUPLICATE_TITLE} ${tag} (${owner})`, exact: true })).toHaveCount(1)
      await expect(row.getByRole("button", { name: `${action} chat: ${DUPLICATE_TITLE} ${tag} (${owner})`, exact: true })).toHaveCount(1)
    }
  }
  for (const key of ["beta", "rallium"] as const) {
    const { chatId, owner } = duplicate(key)
    await expect(sidebar.locator(`[data-chat-id="${chatId}"]`).getByRole("button", { name: `Archive chat: ${DUPLICATE_TITLE} (${owner})`, exact: true })).toHaveCount(1)
  }
  const byProjectActions = (await buttonNames(sidebar)).filter((name) => /^(Fork|Archive) chat: /.test(name))
  expect(new Set(byProjectActions).size).toBe(byProjectActions.length)
  await sidebar.getByRole("group", { name: "Sidebar view" }).getByRole("button", { name: "Sessions" }).click()
  await expect(sidebar.getByRole("region", { name: "Recent sessions" })).toBeVisible()
})

test.describe("on a touch screen", () => {
  test.use({ hasTouch: true })

  test("keyboard and touch open and archive exactly the duplicate-titled session their visible name points to, leaving its twin and the open chat's draft alone", async ({ page }) => {
    const home = chatOf(fixtureSessions(0)[0]?.id)
    const draft = "Draft kept while using the rail"
    const sidebar = await openChatWithRail(page, 1440)
    const workspace = page.getByRole("navigation", { name: "Workspace" })
    const composer = page.getByRole("textbox", { name: "Chat input" })
    await composer.click()
    await page.keyboard.type(draft)
    const alphaA = duplicate("alphaA")
    const alphaB = duplicate("alphaB")
    const rallium = duplicate("rallium")
    const tagA = await shownTag(sidebar, alphaA.chatId)
    const tagB = await shownTag(sidebar, alphaB.chatId)
    const row = (chatId: string) => sidebar.locator(`[data-chat-id="${chatId}"]`)
    const homeButton = row(home).getByRole("button").first()

    await sidebar.getByRole("button", { name: new RegExp(`^${DUPLICATE_TITLE} ${escaped(tagB)} ${alphaA.owner}`) }).focus()
    await page.keyboard.press("Enter")
    await expect(page).toHaveURL(new RegExp(`/chat/${alphaB.chatId}$`))
    await expect(composer).toBeFocused()

    await sidebar.getByRole("button", { name: new RegExp(`^${DUPLICATE_TITLE} ${rallium.owner}`) }).focus()
    await page.keyboard.press("Tab")
    await expect(page.locator(":focus")).toHaveAccessibleName(`Fork chat: ${DUPLICATE_TITLE} (${rallium.owner})`)
    await page.keyboard.press("Tab")
    const archiveRallium = sidebar.getByRole("button", { name: `Archive chat: ${DUPLICATE_TITLE} (${rallium.owner})`, exact: true })
    await expect(archiveRallium).toBeFocused()
    await expect.poll(() => archiveRallium.evaluate((button) => getComputedStyle(button.parentElement ?? button).opacity)).toBe("1")
    await page.keyboard.press("Enter")
    await expect(row(rallium.chatId)).toHaveCount(0)
    await expect(row(alphaA.chatId)).toHaveCount(1)
    await expect(row(alphaB.chatId)).toHaveCount(1)

    await homeButton.focus()
    await page.keyboard.press("Enter")
    await expect(page).toHaveURL(new RegExp(`/chat/${home}$`))
    await expect(composer).toHaveText(draft)

    await page.setViewportSize({ width: 390, height: 844 })
    const openSidebar = page.getByRole("button", { name: "Open sidebar" }).first()
    await openSidebar.tap()
    await sidebar.getByRole("button", { name: new RegExp(`^${DUPLICATE_TITLE} ${escaped(tagA)} ${alphaA.owner}`) }).tap()
    await expect(page).toHaveURL(new RegExp(`/chat/${alphaA.chatId}$`))
    await expect(workspace).toBeHidden()

    await openSidebar.tap()
    await sidebar.getByRole("button", { name: `Archive chat: ${DUPLICATE_TITLE} ${tagB} (${alphaB.owner})`, exact: true }).tap()
    await expect(row(alphaB.chatId)).toHaveCount(0)
    await expect(row(alphaA.chatId)).toHaveCount(1)
    await expect(row(alphaA.chatId).getByText(TAG)).toHaveCount(0)
    if (!(await workspace.isVisible())) await openSidebar.tap()
    await homeButton.tap()
    await expect(page).toHaveURL(new RegExp(`/chat/${home}$`))
    await expect(composer).toHaveText(draft)
  })
})


test("keyboard focus on the chat input and on the open destination menu draws the brand focus outline", async ({ page }) => {
  if (!boot) throw new Error("boot failed")
  await page.setViewportSize({ width: 1440, height: 900 })
  await page.goto(`${boot.baseUrl}/chat/${chatOf(fixtureSessions(0)[0]?.id)}`)
  const outlineAround = (target: Locator) => target.evaluate((element) => {
    for (let node: Element | null = element; node; node = node.parentElement) {
      const style = getComputedStyle(node)
      if (style.outlineStyle !== "none" && Number.parseFloat(style.outlineWidth) >= 2) return style.outlineColor
    }
    return null
  })
  const composer = page.getByRole("textbox", { name: "Chat input" })
  await page.keyboard.press("Shift")
  await composer.focus()
  await expect.poll(() => outlineAround(composer)).toBe("rgb(186, 64, 100)")
  const destination = page.getByRole("combobox", { name: "Choose open destination" })
  await destination.focus()
  await expect(destination).toBeFocused()
  await expect.poll(() => outlineAround(destination)).toBe("rgb(186, 64, 100)")
})
