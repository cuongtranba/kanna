import { test, expect, type Browser, type Locator, type Page } from "@playwright/test"
import { execFileSync } from "node:child_process"
import { mkdir, writeFile } from "node:fs/promises"
import { join } from "node:path"
import { bootKanna, type KannaBoot } from "./boot"
import { writeFixtureScenarios } from "./fixture-agent"
import { wsCommand } from "./ws-command"

const TITLE = "Sort the rail by activity"
const EDIT_PROMPT = "Sort the rail by activity"
const PLAN_PROMPT = "Plan the rail follow-up"
const PLAN = "1. Pin the active session\n2. Re-run the rail checks"
const DRAFT = "Keep this draft while I look around"

let boot: KannaBoot | undefined
let chatId = ""

function git(cwd: string, args: string[]) {
  execFileSync("git", args, {
    cwd,
    stdio: "ignore",
    env: { ...process.env, GIT_TERMINAL_PROMPT: "0", GIT_CONFIG_GLOBAL: "/dev/null", GIT_CONFIG_NOSYSTEM: "1", GIT_AUTHOR_NAME: "Fixture", GIT_AUTHOR_EMAIL: "fixture@example.invalid", GIT_COMMITTER_NAME: "Fixture", GIT_COMMITTER_EMAIL: "fixture@example.invalid" },
  })
}

function repoOf(home: string): string {
  return join(home, "work", "rail-app")
}

async function command(page: Page, id: string, body: object): Promise<Record<string, unknown>> {
  const envelope = JSON.parse(await wsCommand(page, id, body))
  if (envelope.type !== "ack") throw new Error(`${id} failed: ${JSON.stringify(envelope)}`)
  return envelope.result ?? {}
}

function views(page: Page): Locator {
  return page.getByRole("navigation", { name: "Session views" }).filter({ visible: true })
}

function waitingRow(page: Page): Locator {
  return page.getByRole("group", { name: "Waiting for your decision" })
}

async function sameRow(a: Locator, b: Locator) {
  const [first, second] = await Promise.all([a.boundingBox(), b.boundingBox()])
  if (!first || !second) throw new Error("row parts are not laid out")
  expect(Math.abs((first.y + first.height / 2) - (second.y + second.height / 2))).toBeLessThan(2)
}

async function openAt(browser: Browser, width: number): Promise<Page> {
  if (!boot) throw new Error("boot failed")
  const context = await browser.newContext(width === 390 ? { viewport: { width, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true } : { viewport: { width, height: 900 } })
  const page = await context.newPage()
  await page.goto(`${boot.baseUrl}/chat/${chatId}`)
  await expect(page.getByRole("button", { name: "Approve plan" }).or(page.getByRole("button", { name: /approve/i })).first()).toBeAttached({ timeout: 30_000 })
  return page
}

test.beforeAll(async ({ browser }: { browser: Browser }) => {
  boot = await bootKanna({
    agent: "fixture",
    seed: async (home) => {
      await mkdir(repoOf(home), { recursive: true })
      await writeFile(join(repoOf(home), "Sidebar.tsx"), "groupByProject(sessions)\n")
      git(repoOf(home), ["init", "-q", "-b", "main"])
      git(repoOf(home), ["add", "."])
      git(repoOf(home), ["commit", "-q", "-m", "fixture: initial"])
      await writeFixtureScenarios(home, {
        [EDIT_PROMPT]: { edit: { file: "Sidebar.tsx", before: "groupByProject(sessions)", after: "groupByActivity(sessions)" }, reply: "I sorted the rail by recent activity." },
        [PLAN_PROMPT]: { plan: PLAN, reply: "I will follow the plan." },
      })
    },
  })
  const page = await browser.newPage()
  await page.goto(boot.baseUrl)
  await page.waitForSelector("[data-sidebar]", { state: "attached" })
  const projectId = String((await command(page, "open", { type: "project.open", localPath: repoOf(boot.kannaHome) })).projectId ?? "")
  chatId = String((await command(page, "create", { type: "chat.create", projectId })).chatId ?? "")
  await command(page, "rename", { type: "chat.rename", chatId, title: TITLE })
  await command(page, "send-edit", { type: "chat.send", chatId, content: EDIT_PROMPT, provider: "claude" })
  await page.goto(`${boot.baseUrl}/chat/${chatId}`)
  await expect(page.locator("[data-turn-outcome='completed']").last()).toBeAttached({ timeout: 30_000 })
  await command(page, "send-plan", { type: "chat.send", chatId, content: PLAN_PROMPT, provider: "claude" })
  await expect(page.getByText("Pin the active session").first()).toBeAttached({ timeout: 30_000 })
  await page.close()
})

test.afterAll(async () => {
  await boot?.stop()
})

for (const width of [390, 1440] as const) {
  for (const view of ["Changes", "Activity"] as const) {
    test(`at ${width}px the waiting row in ${view} is one row, and Open request shows the plan request in the conversation with focus on it`, async ({ browser }) => {
      const page = await openAt(browser, width)
      const composer = page.getByRole("textbox", { name: "Chat input" })
      await composer.fill(DRAFT)
      await views(page).getByRole("button", { name: view }).click()
      const row = waitingRow(page)
      await expect(row).toBeVisible()
      const open = row.getByRole("button", { name: "Open request" })
      await sameRow(row.getByText("Waiting for your decision"), open)
      await open.click()
      await expect(views(page).getByRole("button", { name: "Conversation" })).toHaveAttribute("aria-current", "page")
      const request = page.locator("[data-message-id]").filter({ hasText: "Pin the active session" }).last()
      await expect(request).toBeFocused()
      await expect(request).toBeInViewport()
      await expect(composer).toHaveText(DRAFT)
      await page.context().close()
    })
  }
}

test("Activity puts recent actions behind a real count on the status row and opens them on demand, by pointer and keyboard", async ({ browser }) => {
  const page = await openAt(browser, 1440)
  await views(page).getByRole("button", { name: "Activity" }).click()
  const activity = page.getByRole("region", { name: "Session activity" })
  const actions = activity.getByRole("button", { name: "2 actions" })
  await expect(actions).toHaveAttribute("aria-expanded", "false")
  await expect(activity.getByRole("region", { name: "Recent actions" })).toHaveCount(0)
  await actions.click()
  await expect(actions).toHaveAttribute("aria-expanded", "true")
  const recent = activity.getByRole("region", { name: "Recent actions" })
  await expect(recent.getByRole("listitem")).toHaveCount(2)
  await expect(recent).toContainText("Sidebar.tsx")
  await actions.press("Enter")
  await expect(actions).toHaveAttribute("aria-expanded", "false")
  await expect(recent).toHaveCount(0)
  await page.context().close()
})

for (const width of [390, 1440] as const) {
  test(`at ${width}px Changes and Activity name the session's checkout in the session header, whose Open in Inspector opens that view in the Inspector`, async ({ browser }) => {
    for (const view of ["Changes", "Activity"] as const) {
      const page = await openAt(browser, width)
      await views(page).getByRole("button", { name: view }).click()
      const header = page.getByRole("banner", { name: TITLE }).filter({ visible: true })
      await expect(header.getByRole("paragraph")).toHaveText(/^main · .*work\/rail-app$/)
      const open = header.getByRole("button", { name: "Open in Inspector" })
      await expect(open).toHaveAccessibleDescription(/^main · .*work\/rail-app$/)
      await expect(open).toBeInViewport()
      await open.click()
      const inspector = page.getByRole("region", { name: "Inspector" })
      await expect(inspector.getByRole("tab", { name: view })).toHaveAttribute("aria-selected", "true")
      await page.context().close()
    }
  })
}

test("a turn that starts with a tool call shows it as a count on the assistant row, and expanding the count shows the call", async ({ browser }) => {
  const page = await openAt(browser, 1440)
  const firstTurn = page.locator("[data-transcript-row-id]").filter({ has: page.getByRole("button", { name: "1 edit" }) })
  const edits = firstTurn.getByRole("button", { name: "1 edit" })
  await expect(edits).toHaveAttribute("aria-expanded", "false")
  await expect(firstTurn.locator("[data-message-id]")).toHaveCount(0)
  await edits.click()
  await expect(edits).toHaveAttribute("aria-expanded", "true")
  await expect(firstTurn.locator("[data-message-id]")).toContainText("Sidebar.tsx")
  await page.context().close()
})
