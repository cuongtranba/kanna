import { test, expect, type Page } from "@playwright/test"
import { execFileSync } from "node:child_process"
import { mkdir, writeFile } from "node:fs/promises"
import { join } from "node:path"
import { bootKanna, type KannaBoot } from "./boot"
import { EDIT_MARK } from "./fixture-agent"
import { wsCommand } from "./ws-command"

const WORKTREE_TITLE = "Sort the rail by activity"
const MAIN_TITLE = "Review the rail spacing"
const BRANCH = "rail-activity"

let boot: KannaBoot | undefined
let projectId = ""
const chats = new Map<string, string>()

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

function worktreeOf(home: string): string {
  return join(home, "worktrees", BRANCH)
}

function chatOf(title: string): string {
  const id = chats.get(title)
  if (!id) throw new Error(`fixture chat missing: ${title}`)
  return id
}

async function command(page: Page, id: string, body: object): Promise<Record<string, unknown>> {
  const envelope = JSON.parse(await wsCommand(page, id, body))
  if (envelope.type !== "ack") throw new Error(`${id} failed: ${JSON.stringify(envelope)}`)
  return envelope.result ?? {}
}

function panes(page: Page) {
  return page.locator("[data-pane-id]")
}

function paneShowing(page: Page, title: string) {
  return panes(page).filter({ has: page.locator('[role="tab"][aria-selected="true"]').filter({ hasText: title }) })
}

function completedIn(page: Page, title: string) {
  return paneShowing(page, title).locator("[data-turn-outcome='completed']").last()
}

async function sideBySide(page: Page) {
  if (!boot) throw new Error("boot failed")
  await page.setViewportSize({ width: 1440, height: 900 })
  await page.goto(`${boot.baseUrl}/chat/${chatOf(WORKTREE_TITLE)}`)
  await expect(panes(page)).toHaveCount(1)
  await page.getByRole("region", { name: "Recent sessions" }).getByRole("button", { name: new RegExp(`^${MAIN_TITLE}`) }).click()
  await expect(page.getByRole("tab", { name: new RegExp(MAIN_TITLE) })).toHaveAttribute("aria-selected", "true")
  await page.getByRole("button", { name: "Split right" }).click()
  await expect(panes(page)).toHaveCount(2)
  await expect(paneShowing(page, WORKTREE_TITLE)).toHaveCount(1)
  await expect(paneShowing(page, MAIN_TITLE)).toHaveCount(1)
}

test.beforeAll(async ({ browser }) => {
  boot = await bootKanna({
    agent: "fixture",
    seed: async (home) => {
      const repo = repoOf(home)
      await mkdir(repo, { recursive: true })
      await writeFile(join(repo, "Sidebar.tsx"), "groupByProject(sessions)\n")
      git(repo, ["init", "-q", "-b", "main"])
      git(repo, ["add", "."])
      git(repo, ["commit", "-q", "-m", "fixture: initial"])
      await mkdir(join(home, "worktrees"), { recursive: true })
      git(repo, ["worktree", "add", "-q", "-b", BRANCH, worktreeOf(home)])
    },
  })
  const page = await browser.newPage()
  await page.goto(boot.baseUrl)
  await page.waitForSelector("[data-sidebar]", { state: "attached" })
  projectId = String((await command(page, "open", { type: "project.open", localPath: repoOf(boot.kannaHome) })).projectId ?? "")
  for (const title of [WORKTREE_TITLE, MAIN_TITLE]) {
    const binding = title === WORKTREE_TITLE ? { stackBindings: [{ projectId, worktreePath: worktreeOf(boot.kannaHome), role: "primary" }] } : {}
    const chatId = String((await command(page, `create-${title}`, { type: "chat.create", projectId, ...binding })).chatId ?? "")
    await command(page, `rename-${title}`, { type: "chat.rename", chatId, title })
    await command(page, `send-${title}`, { type: "chat.send", chatId, content: `${EDIT_MARK} ${title}`, provider: "claude" })
    chats.set(title, chatId)
    await page.goto(`${boot.baseUrl}/chat/${chatId}`)
    await expect(page.getByText("Fixture agent edited Sidebar.tsx").first()).toBeAttached({ timeout: 30_000 })
  }
  await page.close()
})

test.afterAll(async () => {
  await boot?.stop()
})

test("a turn whose file edit succeeded ends with Completed and View changes, which opens Changes for that session", async ({ page }) => {
  if (!boot) throw new Error("boot failed")
  await page.setViewportSize({ width: 1440, height: 900 })
  await page.goto(`${boot.baseUrl}/chat/${chatOf(WORKTREE_TITLE)}`)
  const card = page.locator("[data-turn-outcome='completed']").last()
  await expect(card).toContainText("Completed")
  await card.getByRole("button", { name: "View changes" }).click()
  const inspector = page.getByRole("region", { name: "Inspector" })
  await expect(inspector.locator("header")).toContainText(WORKTREE_TITLE)
  await expect(inspector.locator("header")).toContainText(BRANCH)
})

for (const via of ["keyboard", "pointer"] as const) {
  test(`View changes pressed by ${via} in the pane that is not focused opens Changes for that pane's session, not the focused one`, async ({ page }) => {
    await sideBySide(page)
    await paneShowing(page, MAIN_TITLE).getByRole("textbox", { name: "Chat input" }).click()
    await expect(paneShowing(page, MAIN_TITLE)).toHaveAttribute("data-pane-focused", "true")
    const viewChanges = completedIn(page, WORKTREE_TITLE).getByRole("button", { name: "View changes" })
    if (via === "keyboard") {
      await viewChanges.focus()
      await page.keyboard.press("Enter")
    } else {
      await viewChanges.click()
    }
    const inspector = page.getByRole("region", { name: "Inspector" })
    await expect(inspector.locator("header")).toContainText(WORKTREE_TITLE)
    await expect(inspector.locator("header")).toContainText(BRANCH)
    await expect(inspector.getByRole("tab", { name: "Changes" })).toHaveAttribute("aria-selected", "true")
    await expect(paneShowing(page, WORKTREE_TITLE)).toHaveAttribute("data-pane-focused", "true")
  })
}

test("on a phone the session's token totals sit clear of Chat settings in the composer footer", async ({ browser }) => {
  if (!boot) throw new Error("boot failed")
  const context = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true })
  const page = await context.newPage()
  await page.goto(`${boot.baseUrl}/chat/${chatOf(MAIN_TITLE)}`)
  const settings = page.getByRole("button", { name: "Chat settings" })
  const tokens = page.getByRole("button", { name: /^Session tokens/ })
  await expect(settings).toBeVisible()
  await expect(tokens).toBeVisible()
  const [a, b] = [await settings.boundingBox(), await tokens.boundingBox()]
  if (!a || !b) throw new Error("footer controls have no box")
  const overlaps = a.x < b.x + b.width && b.x < a.x + a.width && a.y < b.y + b.height && b.y < a.y + a.height
  expect(overlaps).toBe(false)
  await context.close()
})
