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
const FAILED_EDIT_PROMPT = "Rename the rail helper"
const PENDING_EDIT_PROMPT = "Rename the rail helper again"
const FOLD_TITLE = "Rename the rail helper"
const CARD_GAP_PX = 18
const RUNNING_TITLE = "Tidy the rail order"
const RUNNING_PROMPT = "Check the rail order"
const RUNNING_EDIT_PROMPT = "Tidy the rail order now"
const RUNNING_SAY = "I am checking the rail order."

let boot: KannaBoot | undefined
let chatId = ""
let projectId = ""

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
      await writeFile(join(repoOf(home), "RailOrder.ts"), "orderRail(sessions)\n")
      git(repoOf(home), ["init", "-q", "-b", "main"])
      git(repoOf(home), ["add", "."])
      git(repoOf(home), ["commit", "-q", "-m", "fixture: initial"])
      await writeFixtureScenarios(home, {
        [EDIT_PROMPT]: { edit: { file: "Sidebar.tsx", before: "groupByProject(sessions)", after: "groupByActivity(sessions)" }, reply: "I sorted the rail by recent activity." },
        [PLAN_PROMPT]: { plan: PLAN, reply: "I will follow the plan." },
        [FAILED_EDIT_PROMPT]: { edit: { file: "Sidebar.tsx", before: "groupByMissing(sessions)", after: "groupByRecent(sessions)" }, reply: "The rename did not apply." },
        [PENDING_EDIT_PROMPT]: { pendingEdit: { file: "Sidebar.tsx" } },
        [RUNNING_PROMPT]: { hold: RUNNING_SAY },
        [RUNNING_EDIT_PROMPT]: { edit: { file: "RailOrder.ts", before: "orderRail(sessions)", after: "orderRailByActivity(sessions)" }, hold: "I changed the rail order and am checking it." },
      })
    },
  })
  const page = await browser.newPage()
  await page.goto(boot.baseUrl)
  await page.waitForSelector("[data-sidebar]", { state: "attached" })
  projectId = String((await command(page, "open", { type: "project.open", localPath: repoOf(boot.kannaHome) })).projectId ?? "")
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
      const header = page.getByRole("banner", { name: TITLE }).filter({ visible: true })
      const status = header.getByText("Needs you", { exact: true })
      const pin = header.getByRole("button", { name: /^(Pin|Unpin)$/ })
      const before = await Promise.all([status.boundingBox(), pin.boundingBox()])
      await views(page).getByRole("button", { name: view }).click()
      await expect(header.getByRole("button", { name: "Open in Inspector" })).toBeVisible()
      const after = await Promise.all([status.boundingBox(), pin.boundingBox()])
      for (const [index, box] of before.entries()) {
        const moved = after[index]
        if (!box || !moved) throw new Error("the header status or Pin is not laid out")
        expect(Math.abs(moved.x - box.x), `${index === 0 ? "status" : "Pin"} moved sideways in ${view}`).toBeLessThan(0.5)
      }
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


function foldCount(page: Page): Locator {
  return page.getByRole("button", { name: /^\d+ (edit|edits|action|actions)\b/ })
}

test("a reply that starts with a failed tool call shows the failure on its own row instead of folding it into a count, and a call still running stays in view with its progress", async ({ browser }) => {
  if (!boot) throw new Error("boot failed")
  const setup = await browser.newPage()
  await setup.goto(boot.baseUrl)
  await setup.waitForSelector("[data-sidebar]", { state: "attached" })
  const foldChatId = String((await command(setup, "create-fold", { type: "chat.create", projectId })).chatId ?? "")
  await command(setup, "rename-fold", { type: "chat.rename", chatId: foldChatId, title: FOLD_TITLE })
  await command(setup, "send-failed-edit", { type: "chat.send", chatId: foldChatId, content: FAILED_EDIT_PROMPT, provider: "claude" })
  await setup.close()

  const context = await browser.newContext({ viewport: { width: 1440, height: 900 } })
  const page = await context.newPage()
  await page.goto(`${boot.baseUrl}/chat/${foldChatId}`)
  await expect(page.getByText("The rename did not apply.")).toBeVisible({ timeout: 30_000 })
  const failed = page.locator("[data-message-id]").filter({ hasText: "Sidebar.tsx" })
  await expect(failed).toHaveCount(1)
  await expect(failed).toBeVisible()
  await expect(foldCount(page)).toHaveCount(0)

  await command(page, "send-pending-edit", { type: "chat.send", chatId: foldChatId, content: PENDING_EDIT_PROMPT, provider: "claude" })
  const running = page.locator("[data-message-id]").filter({ hasText: "Sidebar.tsx" })
  await expect(running).toHaveCount(2, { timeout: 30_000 })
  await expect(running.last()).toBeVisible()
  await expect(foldCount(page)).toHaveCount(0)
  await command(page, "cancel-pending-edit", { type: "chat.cancel", chatId: foldChatId })
  await context.close()
})

async function hitAreaOf(target: Locator): Promise<{ left: number; right: number; top: number; bottom: number }> {
  return await target.evaluate((element) => {
    const box = element.getBoundingClientRect()
    const after = getComputedStyle(element, "::after")
    if (after.position !== "absolute") return { left: box.left, right: box.right, top: box.top, bottom: box.bottom }
    const width = Math.max(parseFloat(after.width) || 0, parseFloat(after.minWidth) || 0)
    const height = parseFloat(after.height) || 0
    const [shiftX = "0px", shiftY = "0px"] = after.translate === "none" ? [] : after.translate.split(" ")
    const along = (value: string, size: number) => value.endsWith("%") ? (parseFloat(value) / 100) * size : parseFloat(value) || 0
    const left = box.left + element.clientLeft + (parseFloat(after.left) || 0) + along(shiftX, width)
    const top = box.top + element.clientTop + (parseFloat(after.top) || 0) + along(shiftY, height)
    return { left: Math.min(left, box.left), right: Math.max(left + width, box.right), top: Math.min(top, box.top), bottom: Math.max(top + height, box.bottom) }
  })
}

async function takesTapsAtEdges(target: Locator) {
  const area = await hitAreaOf(target)
  expect(area.right - area.left).toBeGreaterThanOrEqual(44)
  expect(area.bottom - area.top).toBeGreaterThanOrEqual(44)
  const midX = (area.left + area.right) / 2
  const midY = (area.top + area.bottom) / 2
  const edges = [[area.left + 1, midY], [area.right - 1, midY], [midX, area.top + 1], [midX, area.bottom - 1]]
  for (const [x, y] of edges) {
    const missed = await target.evaluate((element, point) => {
      const found = document.elementFromPoint(point.x, point.y)
      if (found !== null && (found === element || element.contains(found))) return null
      return found === null ? "nothing" : `${found.tagName.toLowerCase()} ${found.getAttribute("aria-label") ?? found.textContent?.slice(0, 40) ?? ""}`
    }, { x, y })
    expect(missed, `tap at ${Math.round(x)},${Math.round(y)}`).toBeNull()
  }
}

function overlaps(a: { left: number; right: number; top: number; bottom: number }, b: { left: number; right: number; top: number; bottom: number }): boolean {
  return a.left < b.right - 0.5 && b.left < a.right - 0.5 && a.top < b.bottom - 0.5 && b.top < a.bottom - 0.5
}

test("at 390px the tool count beside the author and the actions on the Activity status row take taps across their whole 44px area, edges included, and no two areas overlap", async ({ browser }) => {
  const page = await openAt(browser, 390)
  const count = page.getByRole("button", { name: "1 edit" })
  await count.evaluate((element) => element.scrollIntoView({ block: "center" }))
  await takesTapsAtEdges(count)
  const sessionStarted = page.getByRole("button", { name: /Session started/ }).first()
  const [countArea, startedArea] = await Promise.all([hitAreaOf(count), hitAreaOf(sessionStarted)])
  expect(overlaps(countArea, startedArea), "count and Session started tap areas").toBe(false)
  const authorGap = await count.evaluate((element) => {
    const mark = element.parentElement?.querySelector("svg")
    const line = [...document.querySelectorAll("[data-transcript-row-id]")].find((row) => row.textContent?.startsWith("Session started"))
    if (!mark || !line) throw new Error("author mark or Session started row missing")
    return mark.getBoundingClientRect().top - line.getBoundingClientRect().bottom
  })
  expect(authorGap, "the count's tap room grows into the gap under the author instead of pushing the author below the Session started line").toBeLessThan(0.5)

  await views(page).getByRole("button", { name: "Activity" }).click()
  const activity = page.getByRole("region", { name: "Session activity" })
  const actions = activity.getByRole("button", { name: "2 actions" })
  const open = waitingRow(page).getByRole("button", { name: "Open request" })
  const header = page.getByRole("banner", { name: TITLE }).filter({ visible: true })
  const inspector = header.getByRole("button", { name: "Open in Inspector" })
  for (const target of [actions, open, inspector]) {
    await target.evaluate((element) => element.scrollIntoView({ block: "center" }))
    await takesTapsAtEdges(target)
  }
  const areas = await Promise.all([actions, open, inspector].map(hitAreaOf))
  for (let first = 0; first < areas.length; first += 1) {
    for (let second = first + 1; second < areas.length; second += 1) {
      expect(overlaps(areas[first]!, areas[second]!), `areas ${first} and ${second}`).toBe(false)
    }
  }
  await page.context().close()
})

test("a running turn sits in a status box above the composer that offers View changes only once this turn has changed a file, keeps Stop in the composer and runs nothing on its own", async ({ browser }) => {
  if (!boot) throw new Error("boot failed")
  const setup = await browser.newPage()
  await setup.goto(boot.baseUrl)
  await setup.waitForSelector("[data-sidebar]", { state: "attached" })
  const runningChatId = String((await command(setup, "create-running", { type: "chat.create", projectId })).chatId ?? "")
  await command(setup, "rename-running", { type: "chat.rename", chatId: runningChatId, title: RUNNING_TITLE })
  await setup.close()

  for (const width of [390, 1440] as const) {
    const context = await browser.newContext(width === 390 ? { viewport: { width, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true } : { viewport: { width, height: 900 } })
    const page = await context.newPage()
    await page.goto(`${boot.baseUrl}/chat/${runningChatId}`)
    await page.waitForSelector("[data-sidebar]", { state: "attached" })
    const prompt = width === 390 ? RUNNING_PROMPT : RUNNING_EDIT_PROMPT
    await command(page, `send-running-${width}`, { type: "chat.send", chatId: runningChatId, content: prompt, provider: "claude" })
    const box = page.locator("[data-turn-outcome='running']")
    await expect(box).toBeVisible({ timeout: 30_000 })
    await expect(box).toContainText("Running")
    await expect(page.getByRole("button", { name: "Stop" })).toBeVisible()
    await expect(page.getByText(/Finish demo run/i)).toHaveCount(0)
    const viewChanges = box.getByRole("button", { name: "View changes" })
    if (width === 390) {
      await expect(page.getByText(RUNNING_SAY).first()).toBeAttached()
      await expect(viewChanges).toHaveCount(0)
    } else {
      await expect(viewChanges).toBeVisible({ timeout: 30_000 })
    }
    const composer = page.getByRole("textbox", { name: "Chat input" })
    const [boxRect, composerRect] = await Promise.all([box.boundingBox(), composer.boundingBox()])
    if (!boxRect || !composerRect) throw new Error("running box or composer is not laid out")
    expect(composerRect.y).toBeGreaterThan(boxRect.y + boxRect.height)
    if (width === 390) {
      const replyRect = await page.getByText(RUNNING_SAY).first().boundingBox()
      if (!replyRect) throw new Error("the running reply is not laid out")
      expect(boxRect.y - (replyRect.y + replyRect.height), "gap from the reply to the running box").toBeCloseTo(CARD_GAP_PX, 0)
    }
    if (width === 1440) {
      await viewChanges.click()
      await expect(page.locator("[data-session-file-change='RailOrder.ts']")).toBeVisible({ timeout: 30_000 })
      await expect(views(page).getByRole("button", { name: "Changes" })).toHaveAttribute("aria-current", "page")
    }
    await command(page, `cancel-running-${width}`, { type: "chat.cancel", chatId: runningChatId })
    await expect(box).toHaveCount(0, { timeout: 30_000 })
    await context.close()
  }
})
