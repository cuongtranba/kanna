import { test, expect, type Browser, type Locator, type Page } from "@playwright/test"
import { execFileSync } from "node:child_process"
import { mkdir, writeFile } from "node:fs/promises"
import { join } from "node:path"
import { bootKanna, type KannaBoot } from "./boot"
import { writeFixtureScenarios } from "./fixture-agent"
import { wsCommand } from "./ws-command"

const WORKTREE_TITLE = "Sort the rail by activity"
const MAIN_TITLE = "Review the rail spacing"
const OTHER_TITLE = "Tighten the header copy"
const BRANCH = "rail-activity"
const OTHER_BRANCH = "header-copy"
const DRAFT = "Keep this draft while I look at the diff"
const CLEAN_TITLE = "Explain the release notes"
const LOOSE_TITLE = "Summarise the meeting notes"

let boot: KannaBoot | undefined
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

function otherRepoOf(home: string): string {
  return join(home, "other", "rail-app")
}

function cleanRepoOf(home: string): string {
  return join(home, "clean", "notes-app")
}

function looseFolderOf(home: string): string {
  return join(home, "loose", "notes")
}

function worktreeOf(home: string): string {
  return join(home, "worktrees", BRANCH)
}

async function initRepo(repo: string, file: string, content: string) {
  await mkdir(repo, { recursive: true })
  await writeFile(join(repo, file), content)
  git(repo, ["init", "-q", "-b", "main"])
  git(repo, ["add", "."])
  git(repo, ["commit", "-q", "-m", "fixture: initial"])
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

function completedIn(scope: Locator) {
  return scope.locator("[data-turn-outcome='completed']").last()
}

function inspector(page: Page) {
  return page.getByRole("region", { name: "Inspector" })
}

function sessionChanges(scope: Locator | Page) {
  return scope.getByRole("region", { name: "Session changes" })
}

async function press(target: Locator, via: "keyboard" | "pointer") {
  if (via === "keyboard") {
    await target.focus()
    await target.press("Enter")
  } else {
    await target.click()
  }
}

async function twoProjects(page: Page) {
  if (!boot) throw new Error("boot failed")
  await page.setViewportSize({ width: 1440, height: 900 })
  await page.goto(`${boot.baseUrl}/chat/${chatOf(OTHER_TITLE)}`)
  await expect(panes(page)).toHaveCount(1)
  await page.getByRole("region", { name: "Recent sessions" }).getByRole("button", { name: new RegExp(`^${MAIN_TITLE}`) }).click()
  await expect(page.getByRole("tab", { name: new RegExp(MAIN_TITLE) })).toHaveAttribute("aria-selected", "true")
  await page.getByRole("button", { name: "Split right" }).click()
  await expect(paneShowing(page, OTHER_TITLE)).toHaveCount(1)
  await expect(paneShowing(page, MAIN_TITLE)).toHaveCount(1)
  await paneShowing(page, MAIN_TITLE).getByRole("textbox", { name: "Chat input" }).click()
  await expect(paneShowing(page, MAIN_TITLE)).toHaveAttribute("data-pane-focused", "true")
}

async function expectInspectorShowsOtherPatch(page: Page) {
  await expect(inspector(page).locator("header")).toContainText(OTHER_TITLE)
  const panel = inspector(page).getByRole("tabpanel", { name: "Changes" })
  await expect(panel.getByText("Header.tsx", { exact: true })).toBeVisible()
  await expect(panel.getByText("Sidebar.tsx", { exact: true })).toHaveCount(0)
  await panel.getByText("Header.tsx", { exact: true }).click()
  await expect(panel.getByText("Recent sessions", { exact: false }).first()).toBeVisible()
}

test.beforeAll(async ({ browser }: { browser: Browser }) => {
  boot = await bootKanna({
    agent: "fixture",
    seed: async (home) => {
      await initRepo(repoOf(home), "Sidebar.tsx", "groupByProject(sessions)\n")
      await mkdir(join(home, "worktrees"), { recursive: true })
      git(repoOf(home), ["worktree", "add", "-q", "-b", BRANCH, worktreeOf(home)])
      await initRepo(otherRepoOf(home), "Header.tsx", "title: 'Sessions'\n")
      git(otherRepoOf(home), ["checkout", "-q", "-b", OTHER_BRANCH])
      await initRepo(cleanRepoOf(home), "RELEASE.md", "# Release notes\n")
      await mkdir(looseFolderOf(home), { recursive: true })
      await writeFile(join(looseFolderOf(home), "notes.md"), "Meeting notes\n")
      await writeFixtureScenarios(home, {
        [WORKTREE_TITLE]: { edit: { file: "Sidebar.tsx", before: "groupByProject(sessions)", after: "groupByActivity(sessions)" }, reply: "I sorted the rail by recent activity." },
        [MAIN_TITLE]: { edit: { file: "Sidebar.tsx", before: "groupByProject(sessions)", after: "groupByProject(sessions, { gap: 12 })" }, reply: "I widened the gap between rail rows." },
        [CLEAN_TITLE]: { reply: "The release notes cover the rail changes." },
        [LOOSE_TITLE]: { reply: "The meeting agreed to ship on Friday." },
        [OTHER_TITLE]: { edit: { file: "Header.tsx", before: "title: 'Sessions'", after: "title: 'Recent sessions'" }, reply: "I renamed the header to Recent sessions." },
      })
    },
  })
  const page = await browser.newPage()
  await page.goto(boot.baseUrl)
  await page.waitForSelector("[data-sidebar]", { state: "attached" })
  const projectId = String((await command(page, "open", { type: "project.open", localPath: repoOf(boot.kannaHome) })).projectId ?? "")
  const otherProjectId = String((await command(page, "open-other", { type: "project.open", localPath: otherRepoOf(boot.kannaHome) })).projectId ?? "")
  const cleanProjectId = String((await command(page, "open-clean", { type: "project.open", localPath: cleanRepoOf(boot.kannaHome) })).projectId ?? "")
  const looseProjectId = String((await command(page, "open-loose", { type: "project.open", localPath: looseFolderOf(boot.kannaHome) })).projectId ?? "")
  const owners = new Map([[OTHER_TITLE, otherProjectId], [CLEAN_TITLE, cleanProjectId], [LOOSE_TITLE, looseProjectId]])
  for (const title of [WORKTREE_TITLE, MAIN_TITLE, OTHER_TITLE, CLEAN_TITLE, LOOSE_TITLE]) {
    const owner = owners.get(title) ?? projectId
    const binding = title === WORKTREE_TITLE ? { stackBindings: [{ projectId, worktreePath: worktreeOf(boot.kannaHome), role: "primary" }] } : {}
    const chatId = String((await command(page, `create-${title}`, { type: "chat.create", projectId: owner, ...binding })).chatId ?? "")
    await command(page, `rename-${title}`, { type: "chat.rename", chatId, title })
    await command(page, `send-${title}`, { type: "chat.send", chatId, content: title, provider: "claude" })
    chats.set(title, chatId)
    await page.goto(`${boot.baseUrl}/chat/${chatId}`)
    await expect(completedIn(page.locator("body"))).toBeAttached({ timeout: 30_000 })
  }
  await page.close()
})

test.afterAll(async () => {
  await boot?.stop()
})

for (const width of [1440, 801, 390] as const) {
  test(`at ${width}px View changes shows the session's own file and patch inside the session, and Conversation brings back the transcript and the draft`, async ({ browser }) => {
    if (!boot) throw new Error("boot failed")
    const context = await browser.newContext(width === 390 ? { viewport: { width, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true } : { viewport: { width, height: 900 } })
    const page = await context.newPage()
    await page.goto(`${boot.baseUrl}/chat/${chatOf(WORKTREE_TITLE)}`)
    const composer = page.getByRole("textbox", { name: "Chat input" })
    await composer.fill(DRAFT)
    const viewChanges = completedIn(page.locator("body")).getByRole("button", { name: "View changes" })
    const anchor = await viewChanges.boundingBox()
    await viewChanges.click()
    const views = page.getByRole("navigation", { name: "Session views" })
    await expect(views.getByRole("button", { name: "Changes" })).toHaveAttribute("aria-current", "page")
    const changes = sessionChanges(page)
    await expect(changes).toContainText(BRANCH)
    await expect(changes.getByText("Sidebar.tsx", { exact: true })).toBeVisible()
    await expect(changes.getByText("groupByActivity(sessions)", { exact: true })).toBeVisible()
    await expect(changes.getByText("groupByProject(sessions)", { exact: true })).toBeVisible()
    await expect(inspector(page)).toHaveCount(0)
    await expect(composer).toBeVisible()
    await expect(composer).toHaveText(DRAFT)
    await views.getByRole("button", { name: "Conversation" }).click()
    await expect(changes).toHaveCount(0)
    await expect(completedIn(page.locator("body"))).toBeVisible()
    expect((await viewChanges.boundingBox())?.y).toBe(anchor?.y)
    await expect(composer).toHaveText(DRAFT)
    await context.close()
  })
}

test("Open in Inspector from a worktree session's changes opens that checkout's Changes", async ({ page }) => {
  if (!boot) throw new Error("boot failed")
  await page.setViewportSize({ width: 1440, height: 900 })
  await page.goto(`${boot.baseUrl}/chat/${chatOf(WORKTREE_TITLE)}`)
  await completedIn(page.locator("body")).getByRole("button", { name: "View changes" }).click()
  await sessionChanges(page).getByRole("button", { name: "Open in Inspector" }).click()
  await expect(inspector(page).locator("header")).toContainText(WORKTREE_TITLE)
  await expect(inspector(page).locator("header")).toContainText(BRANCH)
  await expect(inspector(page).getByRole("tab", { name: "Changes" })).toHaveAttribute("aria-selected", "true")
})

for (const via of ["keyboard", "pointer"] as const) {
  test(`same project, other worktree: Open in Inspector pressed by ${via} in the pane that is not focused opens that pane's checkout`, async ({ page }) => {
    if (!boot) throw new Error("boot failed")
    await page.setViewportSize({ width: 1440, height: 900 })
    await page.goto(`${boot.baseUrl}/chat/${chatOf(WORKTREE_TITLE)}`)
    await expect(panes(page)).toHaveCount(1)
    await page.getByRole("region", { name: "Recent sessions" }).getByRole("button", { name: new RegExp(`^${MAIN_TITLE}`) }).click()
    await expect(page.getByRole("tab", { name: new RegExp(MAIN_TITLE) })).toHaveAttribute("aria-selected", "true")
    await page.getByRole("button", { name: "Split right" }).click()
    await paneShowing(page, MAIN_TITLE).getByRole("textbox", { name: "Chat input" }).click()
    await expect(paneShowing(page, MAIN_TITLE)).toHaveAttribute("data-pane-focused", "true")
    const worktreePane = paneShowing(page, WORKTREE_TITLE)
    await press(completedIn(worktreePane).getByRole("button", { name: "View changes" }), via)
    await press(sessionChanges(worktreePane).getByRole("button", { name: "Open in Inspector" }), via)
    await expect(inspector(page).locator("header")).toContainText(WORKTREE_TITLE)
    await expect(inspector(page).locator("header")).toContainText(BRANCH)
    await expect(worktreePane).toHaveAttribute("data-pane-focused", "true")
  })

  for (const focusedInspector of ["open", "closed"] as const) {
    test(`other project: with the focused pane's Inspector ${focusedInspector}, View changes and Open in Inspector pressed by ${via} in the other pane show that pane's file and patch and leave the focused pane's Inspector ${focusedInspector}`, async ({ page }) => {
      await twoProjects(page)
      if (focusedInspector === "open") {
        await page.keyboard.press("ControlOrMeta+b")
        await expect(inspector(page).locator("header")).toContainText(MAIN_TITLE)
      }
      const other = paneShowing(page, OTHER_TITLE)
      await press(completedIn(other).getByRole("button", { name: "View changes" }), via)
      await expect(sessionChanges(other).getByText("Header.tsx", { exact: true })).toBeVisible()
      await expect(sessionChanges(other).getByText("title: 'Recent sessions'", { exact: true })).toBeVisible()
      await expect(sessionChanges(other).getByText("Sidebar.tsx", { exact: true })).toHaveCount(0)
      await expect(sessionChanges(paneShowing(page, MAIN_TITLE))).toHaveCount(0)
      await press(sessionChanges(other).getByRole("button", { name: "Open in Inspector" }), via)
      await expectInspectorShowsOtherPatch(page)
      await paneShowing(page, MAIN_TITLE).getByRole("textbox", { name: "Chat input" }).click()
      await expect(paneShowing(page, MAIN_TITLE)).toHaveAttribute("data-pane-focused", "true")
      if (focusedInspector === "open") await expect(inspector(page).locator("header")).toContainText(MAIN_TITLE)
      else await expect(inspector(page)).toHaveCount(0)
    })
  }
}

test("a session whose Inspector was left on History still shows its diff when Changes is asked for, and keeps History when reopened another way", async ({ page }) => {
  if (!boot) throw new Error("boot failed")
  await page.setViewportSize({ width: 1440, height: 900 })
  await page.goto(`${boot.baseUrl}/chat/${chatOf(OTHER_TITLE)}`)
  await page.getByRole("textbox", { name: "Chat input" }).click()
  await page.keyboard.press("ControlOrMeta+b")
  const panel = inspector(page).getByRole("tabpanel", { name: "Changes" })
  await panel.getByRole("button", { name: "History", exact: true }).click()
  await expect(panel.getByText("Header.tsx", { exact: true })).toHaveCount(0)
  await page.keyboard.press("ControlOrMeta+b")
  await expect(inspector(page)).toHaveCount(0)
  await completedIn(page.locator("body")).getByRole("button", { name: "View changes" }).click()
  await sessionChanges(page).getByRole("button", { name: "Open in Inspector" }).click()
  await expectInspectorShowsOtherPatch(page)
  await panel.getByRole("button", { name: "History", exact: true }).click()
  await page.getByRole("textbox", { name: "Chat input" }).click()
  await page.keyboard.press("ControlOrMeta+b")
  await expect(inspector(page)).toHaveCount(0)
  await page.keyboard.press("ControlOrMeta+b")
  await expect(panel.getByText("Header.tsx", { exact: true })).toHaveCount(0)
})

test("the Inspector shortcut typed in the composer of the pane that is not focused acts on that pane's session", async ({ page }) => {
  await twoProjects(page)
  await paneShowing(page, OTHER_TITLE).getByRole("textbox", { name: "Chat input" }).focus()
  await page.keyboard.press("ControlOrMeta+b")
  await expect(inspector(page).locator("header")).toContainText(OTHER_TITLE)
  await expect(paneShowing(page, OTHER_TITLE)).toHaveAttribute("data-pane-focused", "true")
  await paneShowing(page, MAIN_TITLE).getByRole("textbox", { name: "Chat input" }).click()
  await expect(inspector(page)).toHaveCount(0)
})

for (const [title, notice] of [[CLEAN_TITLE, "No file changes yet."], [LOOSE_TITLE, "This folder is not a Git repository, so there are no file changes to show."]] as const) {
  test(`the Changes view of "${title}" says why there is no diff instead of showing a file`, async ({ page }) => {
    if (!boot) throw new Error("boot failed")
    await page.setViewportSize({ width: 1440, height: 900 })
    await page.goto(`${boot.baseUrl}/chat/${chatOf(title)}`)
    await completedIn(page.locator("body")).waitFor({ state: "attached" })
    await page.getByRole("navigation", { name: "Session views" }).getByRole("button", { name: "Changes" }).click()
    await expect(sessionChanges(page)).toContainText(notice)
    await expect(sessionChanges(page).locator("[data-session-file-change]")).toHaveCount(0)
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
