import { test, expect, type Locator, type Page } from "@playwright/test"
import { mkdir, writeFile } from "node:fs/promises"
import { join } from "node:path"
import { bootKanna, type KannaBoot } from "#e2e/boot.ts"
import { inspectPhone } from "#e2e/phone-probe.ts"
import { fixtureSessions, seedWorkspace } from "#e2e/workspace-fixture.ts"
import { wsCommand } from "#e2e/ws-command.ts"

const PHONE = { width: 360, height: 740 }
const PROSE_SESSION = "5e5510aa-0000-4000-8000-00000000f0f0"
const PROSE_PROJECT = "work/rallium"
const LONG_PATH = "src/server/tournament/registration/accept-language-negotiation.adapter.ts"
const PROSE_REPLY = [
  "The negotiation treats an empty `Accept-Language` header like a missing one, in `" + LONG_PATH + "`.",
  "",
  "| Browser sends | Before | After | Notes about the behaviour in this case |",
  "| --- | --- | --- | --- |",
  "| vi-VN first | vi | vi | unchanged, Vietnamese stays the first choice |",
  "| empty | crash | en | falls back to the default locale |",
  "",
  "```ts",
  "export function negotiate(header: string | null, supported: readonly string[], fallback: string): string {",
  "  return header === null ? fallback : pick(header, supported, fallback)",
  "}",
  "```",
].join("\n")
const TWO_LINE_TITLE = "Review sidebar layout for the session rail"
const LONG_TITLE = "Thêm phát hiện ngôn ngữ tiếng Việt cho trang đăng ký giải đấu"

let boot: KannaBoot | undefined
let proseChat = ""
let projectId = ""

test.use({ viewport: PHONE, isMobile: true, hasTouch: true })

async function seedProseSession(home: string): Promise<void> {
  const cwd = join(home, PROSE_PROJECT)
  const dir = join(home, ".claude", "projects", cwd.replace(/[^a-zA-Z0-9]/g, "-"))
  await mkdir(dir, { recursive: true })
  const base = { sessionId: PROSE_SESSION, cwd, version: "2.1.0" }
  const at = (offset: number) => new Date(Date.now() - 60_000 + offset).toISOString()
  const records = [
    { ...base, type: "user", uuid: PROSE_SESSION + "-u", timestamp: at(0), message: { role: "user", content: LONG_TITLE } },
    { ...base, type: "assistant", uuid: PROSE_SESSION + "-a", timestamp: at(1_000), message: { id: PROSE_SESSION + "-m", role: "assistant", model: "claude-opus-5-5", content: [{ type: "text", text: PROSE_REPLY }] } },
  ]
  await writeFile(join(dir, PROSE_SESSION + ".jsonl"), records.map((record) => JSON.stringify(record)).join("\n") + "\n")
}

test.beforeAll(async ({ browser }) => {
  boot = await bootKanna({ seed: async (home) => { await seedWorkspace(home, 0); await seedProseSession(home) } })
  const page = await browser.newPage()
  await page.goto(boot.baseUrl)
  await page.waitForSelector("[data-sidebar]", { state: "attached" })
  const sessionIds = [...fixtureSessions(0).map((session) => session.id), PROSE_SESSION]
  const imported = JSON.parse(await wsCommand(page, "import", { type: "sessions.importClaudeSession", sessionIds }))
  const results: Array<{ chatId?: string }> = imported.result?.results ?? []
  proseChat = results.at(-1)?.chatId ?? ""
  const opened = JSON.parse(await wsCommand(page, "open", { type: "project.open", localPath: join(boot.kannaHome, PROSE_PROJECT) }))
  projectId = opened.result?.projectId ?? ""
  await page.close()
})

test.afterAll(async () => {
  await boot?.stop()
})

async function open(page: Page, path: string): Promise<void> {
  if (!boot) throw new Error("boot failed")
  for (const earlier of ["/projects", "/automations"]) {
    await page.goto(boot.baseUrl + earlier)
    await page.getByRole("heading", { level: 1 }).first().waitFor({ state: "visible" })
  }
  await page.goto(boot.baseUrl + path)
  await page.waitForSelector("[data-sidebar]", { state: "attached" })
  await page.evaluate(() => document.fonts.ready)
}

interface Fit {
  text: string
  lines: number
  width: number
  whole: boolean
}

async function fitOf(target: Locator): Promise<Fit> {
  await expect(target).toBeVisible()
  return await target.evaluate((element) => {
    const range = document.createRange()
    range.selectNodeContents(element)
    const rects = [...range.getClientRects()].filter((rect) => rect.width > 1 && rect.height > 1)
    const box = element.getBoundingClientRect()
    const whole = element.scrollWidth <= element.clientWidth + 1 && element.scrollHeight <= element.clientHeight + 1 && rects.every((rect) => rect.right <= box.right + 1 && rect.bottom <= box.bottom + 1)
    return { text: (element.textContent ?? "").trim(), lines: new Set(rects.filter((rect) => rect.bottom <= box.bottom + 1).map((rect) => Math.round(rect.top))).size, width: box.width, whole }
  })
}

for (const [path, destination] of [["/settings/notifications", "Notifications"], ["/settings/mcp-servers", "MCP servers"], ["/settings/keybindings", "Keybindings"], ["/cron", "Cron jobs"], ["/webhooks", "Webhooks"]] as const) {
  test("the phone header names " + destination + " in full on one line", async ({ page }) => {
    await open(page, path)
    const fit = await fitOf(page.locator("header [data-active-destination]"))
    expect(fit).toMatchObject({ text: destination, lines: 1, whole: true })
  })
}

test("the phone header names a project's Boards page in full", async ({ page }) => {
  await open(page, "/boards/" + projectId)
  expect(await fitOf(page.locator("header [data-active-destination]"))).toMatchObject({ text: "Boards", lines: 1, whole: true })
})

test("a session's title keeps most of the row beside its Inspector, status and pin controls", async ({ page }) => {
  await open(page, "/chat/" + proseChat)
  await page.getByRole("navigation", { name: "Session views" }).getByRole("button", { name: "Changes", exact: true }).click()
  const header = page.locator("header").filter({ has: page.getByRole("navigation", { name: "Session views" }) })
  const title = await fitOf(header.getByRole("heading", { level: 2 }))
  expect(title.width).toBeGreaterThanOrEqual(180)
  expect(title.lines).toBeLessThanOrEqual(2)
  await expect(header.locator("[data-session-state]")).toBeVisible()
})

test("the navigation drawer is wide enough to read session titles", async ({ page }) => {
  await open(page, "/")
  await page.getByRole("button", { name: "Open sidebar" }).click()
  const drawer = page.locator("aside[data-sidebar='open']")
  await expect.poll(async () => await drawer.evaluate((element) => Math.round(element.getBoundingClientRect().left))).toBe(0)
  const width = await drawer.evaluate((element) => element.getBoundingClientRect().width)
  expect(width).toBeGreaterThanOrEqual(300)
  expect(PHONE.width - width).toBeGreaterThanOrEqual(48)
})

test("a session row wraps a long title onto a second line before it cuts it", async ({ page }) => {
  await open(page, "/")
  const title = page.locator("[data-session-order] strong", { hasText: LONG_TITLE.slice(0, 20) }).first()
  await expect(title).toBeVisible()
  expect(await title.evaluate((element) => Math.round(element.getBoundingClientRect().height / Number.parseFloat(getComputedStyle(element).lineHeight)))).toBe(2)
})

test("the home hint, the search title and the projects headings are never cut", async ({ page }) => {
  await open(page, "/")
  expect((await fitOf(page.getByText("Type a message and Kanna finds its project, or choose one."))).whole).toBe(true)
  await page.keyboard.press("ControlOrMeta+k")
  expect((await fitOf(page.getByRole("dialog").getByRole("heading"))).whole).toBe(true)
  await open(page, "/projects")
  for (const heading of await page.getByRole("heading", { level: 2 }).all()) expect(await fitOf(heading)).toMatchObject({ whole: true })
})

test("settings spend the phone's height on settings, not on a pinned machine footer", async ({ page }) => {
  await open(page, "/settings/general")
  await expect(page.getByRole("heading", { name: "General", level: 1 }).or(page.getByRole("heading", { name: "General" }).first())).toBeVisible()
  await expect(page.locator("[data-settings-footer]:visible")).not.toBeInViewport()
})

test("a model row shows the whole model id", async ({ page }) => {
  await open(page, "/settings/models")
  const ids = page.locator("[data-model-id]")
  await expect(ids.first()).toBeVisible()
  for (const id of await ids.all()) expect(await fitOf(id)).toMatchObject({ whole: true })
})

for (const path of ["/", "/projects", "/automations", "/cron", "/webhooks", "/inbox", "/settings/general", "/settings/providers", "/settings/models", "/settings/subagents", "/settings/changelog", "/settings/remote-mcp"]) {
  test("nothing on " + path + " is under 12px, cut without a mark, wrapped inside a control or crushed into a sliver", async ({ page }) => {
    await open(page, path)
    await page.waitForLoadState("networkidle")
    expect(await page.evaluate(inspectPhone)).toEqual({ smallText: [], cutText: [], wrappedLabels: [], crushedColumns: [] })
  })
}

test("the subagent form keeps every provider name on one line", async ({ page }) => {
  await open(page, "/settings/subagents")
  await page.getByRole("button", { name: "Create subagent" }).click()
  await page.getByText("Provider", { exact: true }).scrollIntoViewIfNeeded()
  expect((await page.evaluate(inspectPhone)).wrappedLabels).toEqual([])
})

test("a transcript keeps short identifiers whole, gives table columns room and lets the table scroll", async ({ page }) => {
  await open(page, "/chat/" + proseChat)
  const inline = page.locator("code", { hasText: /^Accept-Language$/ }).first()
  expect((await fitOf(inline)).lines).toBe(1)
  const table = page.locator("table").first()
  await expect(table).toBeVisible()
  const cells = await table.locator("tbody tr").first().locator("td").evaluateAll((all) => all.map((cell) => cell.getBoundingClientRect().width))
  expect(Math.min(...cells.slice(-1))).toBeGreaterThanOrEqual(140)
  const scrolls = await table.evaluate((element) => {
    for (let node: Element | null = element; node; node = node.parentElement) {
      const overflow = getComputedStyle(node).overflowX
      if ((overflow === "auto" || overflow === "scroll") && node.scrollWidth > node.clientWidth) return true
    }
    return false
  })
  expect(scrolls).toBe(true)
  expect((await page.evaluate(inspectPhone)).crushedColumns).toEqual([])
})
