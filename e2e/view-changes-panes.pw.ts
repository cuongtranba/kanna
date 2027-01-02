import { test, expect, type Browser, type Locator, type Page } from "@playwright/test"
import { execFileSync } from "node:child_process"
import { mkdir, writeFile } from "node:fs/promises"
import { join } from "node:path"
import { bootKanna, type KannaBoot } from "#e2e/boot.ts"
import { writeFixtureScenarios } from "#e2e/fixture-agent/index.ts"
import { wsCommand } from "#e2e/ws-command.ts"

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

function openInInspector(scope: Locator | Page) {
  return scope.locator("header").getByRole("button", { name: "Open in Inspector" }).filter({ visible: true })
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
  await paneShowing(page, MAIN_TITLE).getByRole("textbox", { name: "Session input" }).click()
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
    const composer = page.getByRole("textbox", { name: "Session input" })
    await composer.fill(DRAFT)
    const viewChanges = completedIn(page.locator("body")).getByRole("button", { name: "View changes" })
    const anchor = await viewChanges.boundingBox()
    await viewChanges.click()
    const views = page.getByRole("navigation", { name: "Session views" })
    await expect(views.getByRole("button", { name: "Changes" })).toHaveAttribute("aria-current", "page")
    const changes = sessionChanges(page)
    await expect(openInInspector(page)).toHaveAccessibleDescription(new RegExp(BRANCH))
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
  await openInInspector(page).click()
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
    await paneShowing(page, MAIN_TITLE).getByRole("textbox", { name: "Session input" }).click()
    await expect(paneShowing(page, MAIN_TITLE)).toHaveAttribute("data-pane-focused", "true")
    const worktreePane = paneShowing(page, WORKTREE_TITLE)
    await press(completedIn(worktreePane).getByRole("button", { name: "View changes" }), via)
    await press(openInInspector(worktreePane), via)
    await expect(inspector(page).locator("header")).toContainText(WORKTREE_TITLE)
    await expect(inspector(page).locator("header")).toContainText(BRANCH)
    await expect(inspector(page).getByRole("tab", { name: "Changes" })).toBeFocused()
    await press(inspector(page).getByRole("button", { name: "Close inspector" }), via)
    await expect(worktreePane).toHaveAttribute("data-pane-focused", "true")
    await expect(worktreePane.getByRole("textbox", { name: "Session input" })).toBeFocused()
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
      await press(openInInspector(other), via)
      await expectInspectorShowsOtherPatch(page)
      await paneShowing(page, MAIN_TITLE).getByRole("textbox", { name: "Session input" }).click()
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
  await page.getByRole("textbox", { name: "Session input" }).click()
  await page.keyboard.press("ControlOrMeta+b")
  await inspector(page).getByRole("tab", { name: "Changes", exact: true }).click()
  const panel = inspector(page).getByRole("tabpanel", { name: "Changes" })
  await panel.getByRole("button", { name: "History", exact: true }).click()
  await expect(panel.getByText("Header.tsx", { exact: true })).toHaveCount(0)
  await page.keyboard.press("ControlOrMeta+b")
  await expect(inspector(page)).toHaveCount(0)
  await completedIn(page.locator("body")).getByRole("button", { name: "View changes" }).click()
  await openInInspector(page).click()
  await expectInspectorShowsOtherPatch(page)
  await panel.getByRole("button", { name: "History", exact: true }).click()
  await page.getByRole("textbox", { name: "Session input" }).click()
  await page.keyboard.press("ControlOrMeta+b")
  await expect(inspector(page)).toHaveCount(0)
  await page.keyboard.press("ControlOrMeta+b")
  await expect(panel.getByText("Header.tsx", { exact: true })).toHaveCount(0)
})

test("the Inspector shortcut typed in the composer of the pane that is not focused acts on that pane's session", async ({ page }) => {
  await twoProjects(page)
  await paneShowing(page, OTHER_TITLE).getByRole("textbox", { name: "Session input" }).focus()
  await page.keyboard.press("ControlOrMeta+b")
  await expect(inspector(page).locator("header")).toContainText(OTHER_TITLE)
  await expect(paneShowing(page, OTHER_TITLE)).toHaveAttribute("data-pane-focused", "true")
  await paneShowing(page, MAIN_TITLE).getByRole("textbox", { name: "Session input" }).click()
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

test("on a phone the session's token totals sit clear of Session settings in the composer footer", async ({ browser }) => {
  if (!boot) throw new Error("boot failed")
  const context = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true })
  const page = await context.newPage()
  await page.goto(`${boot.baseUrl}/chat/${chatOf(MAIN_TITLE)}`)
  const settings = page.getByRole("button", { name: "Session settings" })
  const tokens = page.getByRole("button", { name: /^Session tokens/ })
  await expect(settings).toBeVisible()
  await expect(tokens).toBeVisible()
  const [a, b] = [await settings.boundingBox(), await tokens.boundingBox()]
  if (!a || !b) throw new Error("footer controls have no box")
  const overlaps = a.x < b.x + b.width && b.x < a.x + a.width && a.y < b.y + b.height && b.y < a.y + a.height
  expect(overlaps).toBe(false)
  await context.close()
})


test("on a phone Session settings and the token totals keep a 44 px touch target without making the composer footer taller than its 36 px controls", async ({ browser }) => {
  if (!boot) throw new Error("boot failed")
  const context = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true })
  const page = await context.newPage()
  await page.goto(`${boot.baseUrl}/chat/${chatOf(MAIN_TITLE)}`)
  for (const control of [page.getByRole("button", { name: "Session settings" }), page.getByRole("button", { name: /^Session tokens/ })]) {
    await expect(control).toBeVisible()
    const box = await control.boundingBox()
    if (!box) throw new Error("footer control has no box")
    expect(box.height).toBeLessThanOrEqual(36)
    const centre = { x: box.x + box.width / 2, y: box.y + box.height / 2 }
    const reached = await control.evaluate((element, points) => points.every((point) => {
      const hit = document.elementFromPoint(point.x, point.y)
      return hit !== null && element.contains(hit)
    }), [{ x: centre.x, y: centre.y - 21 }, { x: centre.x, y: centre.y + 21 }])
    expect(reached).toBe(true)
  }
  await context.close()
})

test("at 1024 px a session with token totals keeps every composer footer control on one row, and the permission control keeps its name", async ({ page }) => {
  if (!boot) throw new Error("boot failed")
  await page.setViewportSize({ width: 1024, height: 768 })
  await page.goto(`${boot.baseUrl}/chat/${chatOf(MAIN_TITLE)}`)
  const footerControls = [
    page.getByRole("button", { name: "Add attachment" }),
    page.getByRole("button", { name: "Full access", exact: true }).filter({ visible: true }),
    page.getByRole("button", { name: /^Session tokens/ }),
    page.getByRole("button", { name: /^(Send message|Stop)$/ }),
  ]
  for (const control of footerControls) await expect(control).toBeVisible()
  const middles = await Promise.all(footerControls.map(async (control) => {
    const box = await control.boundingBox()
    if (!box) throw new Error("footer control has no box")
    return box.y + box.height / 2
  }))
  expect(Math.max(...middles) - Math.min(...middles)).toBeLessThan(2)
})

interface PatchReadLog {
  readonly paths: string[]
  readonly acked: Set<string>
  releaseHeld(): void
}

function routePatchReads(page: Page, decide: (command: { chatId?: string; path?: string }, index: number) => "pass" | "fail" | "hold"): Promise<PatchReadLog> {
  const paths: string[] = []
  const acked = new Set<string>()
  const held: Array<() => void> = []
  const log: PatchReadLog = {
    paths,
    acked,
    releaseHeld: () => {
      for (const send of held.splice(0)) send()
    },
  }
  return page.routeWebSocket(/\/ws$/, (socket) => {
    const server = socket.connectToServer()
    server.onMessage((message) => {
      const text = typeof message === "string" ? message : message.toString()
      const envelope = JSON.parse(text)
      if (envelope.type === "ack" && typeof envelope.id === "string") acked.add(envelope.id)
      socket.send(message)
    })
    socket.onMessage((message) => {
      const text = typeof message === "string" ? message : message.toString()
      const envelope = JSON.parse(text)
      if (envelope.type === "command" && envelope.command?.type === "project.readDiffPatch") {
        const verdict = decide(envelope.command, paths.length)
        paths.push(String(envelope.command.path))
        if (verdict === "fail") {
          socket.send(JSON.stringify({ v: 1, type: "error", id: envelope.id, message: "patch read failed" }))
          return
        }
        if (verdict === "hold") {
          held.push(() => server.send(message))
          return
        }
      }
      server.send(message)
    })
  }).then(() => log)
}

test("in a session's Changes, Retry after the first patch read failed reads the patch exactly once more and shows it, with no remount, tab change or git change", async ({ page }) => {
  if (!boot) throw new Error("boot failed")
  const reads = await routePatchReads(page, (_command, index) => (index === 0 ? "fail" : "pass"))
  await page.setViewportSize({ width: 1440, height: 900 })
  await page.goto(`${boot.baseUrl}/chat/${chatOf(WORKTREE_TITLE)}`)
  await completedIn(page.locator("body")).getByRole("button", { name: "View changes" }).click()
  const changes = sessionChanges(page)
  await expect(changes.getByText("Could not load this change.")).toBeVisible()
  expect(reads.paths).toEqual(["Sidebar.tsx"])
  await changes.getByRole("button", { name: "Retry loading the change to Sidebar.tsx" }).click()
  await expect(changes.getByText("groupByActivity(sessions)", { exact: true })).toBeVisible()
  await expect(changes.getByText("Could not load this change.")).toHaveCount(0)
  expect(reads.paths).toEqual(["Sidebar.tsx", "Sidebar.tsx"])
})

test("a patch read held back until another session of the same project and file shows its own patch never lands in that session, and lands in its own session's Changes", async ({ page }) => {
  if (!boot) throw new Error("boot failed")
  const worktreeChat = chatOf(WORKTREE_TITLE)
  const heldIds: string[] = []
  const reads = await routePatchReads(page, (command) => (command.chatId === worktreeChat && heldIds.length === 0 ? (heldIds.push(worktreeChat), "hold") : "pass"))
  await page.setViewportSize({ width: 1440, height: 900 })
  await page.goto(`${boot.baseUrl}/chat/${worktreeChat}`)
  await completedIn(page.locator("body")).getByRole("button", { name: "View changes" }).click()
  await expect(sessionChanges(page).locator("[aria-busy='true']")).toHaveCount(1)
  await page.locator("[data-sidebar]").getByRole("button", { name: new RegExp(`^${MAIN_TITLE}`) }).first().click()
  await completedIn(paneShowing(page, MAIN_TITLE)).getByRole("button", { name: "View changes" }).click()
  const changes = sessionChanges(page)
  await expect(changes.getByText("groupByProject(sessions, { gap: 12 })", { exact: true })).toBeVisible()
  const ackedBefore = reads.acked.size
  reads.releaseHeld()
  await expect.poll(() => reads.acked.size).toBeGreaterThan(ackedBefore)
  await expect(changes.getByText("groupByProject(sessions, { gap: 12 })", { exact: true })).toBeVisible()
  await expect(changes.getByText("groupByActivity(sessions)", { exact: true })).toHaveCount(0)
  await page.locator("[data-sidebar]").getByRole("button", { name: new RegExp(`^${WORKTREE_TITLE}`) }).first().click()
  const back = sessionChanges(paneShowing(page, WORKTREE_TITLE))
  await expect(back.getByText("groupByActivity(sessions)", { exact: true })).toBeVisible()
  await expect(back.getByText("groupByProject(sessions, { gap: 12 })", { exact: true })).toHaveCount(0)
  expect(reads.paths).toEqual(["Sidebar.tsx", "Sidebar.tsx"])
})

async function focusedOutsideInert(page: Page): Promise<string | null> {
  return page.evaluate(() => {
    const active = document.activeElement
    if (!(active instanceof HTMLElement) || active === document.body || active.closest("[inert]")) return null
    return active.textContent
  })
}

test("switching session views by keyboard keeps focus on the shown tab, never inside the hidden transcript, and Activity shows inline with real progress", async ({ page }) => {
  if (!boot) throw new Error("boot failed")
  await page.setViewportSize({ width: 1440, height: 900 })
  await page.goto(`${boot.baseUrl}/chat/${chatOf(WORKTREE_TITLE)}`)
  const composer = page.getByRole("textbox", { name: "Session input" })
  await composer.fill(DRAFT)
  const views = page.getByRole("navigation", { name: "Session views" }).filter({ visible: true })
  await press(views.getByRole("button", { name: "Changes" }), "keyboard")
  await expect(views.getByRole("button", { name: "Changes" })).toHaveAttribute("aria-current", "page")
  await expect.poll(() => focusedOutsideInert(page)).toBe("Changes")
  await page.keyboard.press("Tab")
  await expect.poll(() => focusedOutsideInert(page)).toBe("Activity")
  await page.keyboard.press("Enter")
  await expect(views.getByRole("button", { name: "Activity" })).toHaveAttribute("aria-current", "page")
  await expect.poll(() => focusedOutsideInert(page)).toBe("Activity")
  const activity = page.getByRole("region", { name: "Session activity" })
  await expect(activity).toContainText("Session started in")
  await expect(activity.getByRole("region", { name: "Recent actions" })).toHaveCount(0)
  await activity.getByRole("button", { name: "1 action" }).click()
  await expect(activity.getByRole("region", { name: "Recent actions" })).toContainText("Sidebar.tsx")
  await expect(activity.getByRole("region", { name: "Subagent runs" })).toHaveCount(0)
  await expect(activity).not.toContainText("Nothing queued.")
  await expect(inspector(page)).toHaveCount(0)
  await expect(composer).toHaveText(DRAFT)
  await press(views.getByRole("button", { name: "Conversation" }), "keyboard")
  await expect(activity).toHaveCount(0)
  await expect.poll(() => focusedOutsideInert(page)).toBe("Conversation")
  await expect(completedIn(page.locator("body"))).toBeVisible()
  await expect(composer).toHaveText(DRAFT)
})

for (const [width, height] of [[390, 844], [800, 900], [801, 900], [1024, 768], [1440, 900]] as const) {
  test(`at ${width}px Activity stays inside the session with its header, tabs and composer, and Open in Inspector opens the Inspector's Activity`, async ({ browser }) => {
    if (!boot) throw new Error("boot failed")
    const context = await browser.newContext(width === 390 ? { viewport: { width, height }, deviceScaleFactor: 2, isMobile: true, hasTouch: true } : { viewport: { width, height } })
    const page = await context.newPage()
    await page.goto(`${boot.baseUrl}/chat/${chatOf(WORKTREE_TITLE)}`)
    const views = page.getByRole("navigation", { name: "Session views" }).filter({ visible: true })
    await views.getByRole("button", { name: "Activity" }).click()
    await expect(views.getByRole("button", { name: "Activity" })).toHaveAttribute("aria-current", "page")
    const activity = page.getByRole("region", { name: "Session activity" })
    await expect(activity).toBeVisible()
    await expect(page.getByRole("heading", { name: WORKTREE_TITLE }).filter({ visible: true })).toBeInViewport()
    await expect(page.getByRole("textbox", { name: "Session input" })).toBeInViewport()
    await expect(inspector(page)).toHaveCount(0)
    await openInInspector(page).click()
    await expect(inspector(page).getByRole("tab", { name: "Activity" })).toHaveAttribute("aria-selected", "true")
    await expect(inspector(page).getByRole("tab", { name: "Activity" })).toBeInViewport()
    await context.close()
  })
}

for (const via of ["keyboard", "pointer"] as const) {
  test(`at 801 px, where the Inspector folds into the session's pane, Open in Inspector pressed by ${via} shows that session's Changes or Activity with focus on it, going back keeps the session's view, focus and draft, and another checkout of the project shows its own`, async ({ browser }) => {
    if (!boot) throw new Error("boot failed")
    const context = await browser.newContext({ viewport: { width: 801, height: 760 } })
    const page = await context.newPage()
    await page.goto(`${boot.baseUrl}/chat/${chatOf(WORKTREE_TITLE)}`)
    const composer = page.getByRole("textbox", { name: "Session input" })
    const views = page.getByRole("navigation", { name: "Session views" }).filter({ visible: true })
    await composer.fill(DRAFT)
    await press(views.getByRole("button", { name: "Changes" }), via)
    await expect(sessionChanges(page)).toBeVisible()
    await press(openInInspector(page), via)
    const changesSection = inspector(page).getByRole("tab", { name: "Changes" })
    await expect(changesSection).toHaveAttribute("aria-selected", "true")
    await expect(changesSection).toBeFocused()
    await expect(changesSection).toBeInViewport()
    await expect(inspector(page).locator("header")).toContainText(WORKTREE_TITLE)
    await expect(inspector(page).locator("header")).toContainText(BRANCH)
    await press(page.getByRole("tab", { name: new RegExp(WORKTREE_TITLE) }), via)
    await expect(views.getByRole("button", { name: "Changes" })).toHaveAttribute("aria-current", "page")
    await expect(sessionChanges(page)).toBeInViewport()
    await expect(composer).toHaveText(DRAFT)
    await expect(composer).toBeFocused()
    await press(views.getByRole("button", { name: "Activity" }), via)
    await press(openInInspector(page), via)
    const activitySection = inspector(page).getByRole("tab", { name: "Activity" })
    await expect(activitySection).toHaveAttribute("aria-selected", "true")
    await expect(activitySection).toBeFocused()
    await expect(activitySection).toBeInViewport()
    await press(page.getByRole("tab", { name: new RegExp(WORKTREE_TITLE) }), via)
    await expect(views.getByRole("button", { name: "Activity" })).toHaveAttribute("aria-current", "page")
    await expect(composer).toHaveText(DRAFT)
    await composer.fill("")
    await page.goto(`${boot.baseUrl}/chat/${chatOf(MAIN_TITLE)}`)
    await press(views.getByRole("button", { name: "Changes" }), via)
    await press(openInInspector(page), via)
    await expect(changesSection).toBeFocused()
    await expect(inspector(page).locator("header")).toContainText(MAIN_TITLE)
    await expect(inspector(page).locator("header")).not.toContainText(BRANCH)
    await context.close()
  })
}

test("a message sent from Changes shows in that session's conversation, and a send that fails keeps the draft without sending it again", async ({ page }) => {
  if (!boot) throw new Error("boot failed")
  let failSend = false
  const sends: string[] = []
  await page.routeWebSocket(/\/ws$/, (socket) => {
    const server = socket.connectToServer()
    socket.onMessage((message) => {
      const text = typeof message === "string" ? message : message.toString()
      const envelope = JSON.parse(text)
      if (envelope.type === "command" && envelope.command?.type === "chat.send") {
        sends.push(String(envelope.command.content))
        if (failSend) {
          socket.send(JSON.stringify({ v: 1, type: "error", id: envelope.id, message: "send failed" }))
          return
        }
      }
      server.send(message)
    })
  })
  await page.setViewportSize({ width: 1440, height: 900 })
  await page.goto(`${boot.baseUrl}/chat/${chatOf(LOOSE_TITLE)}`)
  const views = page.getByRole("navigation", { name: "Session views" }).filter({ visible: true })
  const composer = page.getByRole("textbox", { name: "Session input" })
  await views.getByRole("button", { name: "Changes" }).click()
  await expect(sessionChanges(page)).toBeVisible()
  failSend = true
  await composer.fill("List only the action items")
  await composer.press("Enter")
  await expect.poll(() => sends).toEqual(["List only the action items"])
  await expect(composer).toHaveText("List only the action items")
  failSend = false
  await views.getByRole("button", { name: "Changes" }).click()
  await expect(sessionChanges(page)).toBeVisible()
  await composer.press("Enter")
  await expect(views.getByRole("button", { name: "Conversation" })).toHaveAttribute("aria-current", "page")
  await expect(sessionChanges(page)).toHaveCount(0)
  await expect(page.getByText("List only the action items", { exact: true }).filter({ visible: true })).toHaveCount(1)
  await expect(completedIn(page.locator("body"))).toBeVisible()
  expect(sends).toEqual(["List only the action items", "List only the action items"])
  await expect(composer).toHaveText("")
})

test("after a reload two panes on different projects each show only their own session's changes", async ({ page }) => {
  await twoProjects(page)
  const mainPane = paneShowing(page, MAIN_TITLE)
  const otherPane = paneShowing(page, OTHER_TITLE)
  await mainPane.getByRole("navigation", { name: "Session views" }).filter({ visible: true }).getByRole("button", { name: "Changes" }).click()
  await otherPane.getByRole("navigation", { name: "Session views" }).filter({ visible: true }).getByRole("button", { name: "Changes" }).click()
  await expect(sessionChanges(mainPane).getByText("Sidebar.tsx", { exact: true })).toBeVisible()
  await expect(sessionChanges(otherPane).getByText("Header.tsx", { exact: true })).toBeVisible()
  await page.reload()
  await expect(paneShowing(page, MAIN_TITLE)).toHaveCount(1)
  await expect(paneShowing(page, OTHER_TITLE)).toHaveCount(1)
  for (const [title, own, foreign] of [[MAIN_TITLE, "Sidebar.tsx", "Header.tsx"], [OTHER_TITLE, "Header.tsx", "Sidebar.tsx"]] as const) {
    const pane = paneShowing(page, title)
    await pane.getByRole("navigation", { name: "Session views" }).filter({ visible: true }).getByRole("button", { name: "Changes" }).click()
    await expect(sessionChanges(pane).getByText(own, { exact: true })).toBeVisible()
    await expect(sessionChanges(pane).getByText(foreign, { exact: true })).toHaveCount(0)
  }
})

for (const [width, height] of [[1024, 768], [1440, 900]] as const) {
  test(`at ${width}px Open in Inspector pressed from the keyboard moves focus to the Inspector's selected view of the same session; a later update does not take focus back, and closing returns to the draft with the session where it was`, async ({ browser }) => {
    if (!boot) throw new Error("boot failed")
    for (const view of ["Changes", "Activity"] as const) {
      const context = await browser.newContext({ viewport: { width, height } })
      const page = await context.newPage()
      await page.goto(`${boot.baseUrl}/chat/${chatOf(WORKTREE_TITLE)}`)
      const composer = page.getByRole("textbox", { name: "Session input" })
      await composer.fill(DRAFT)
      const views = page.getByRole("navigation", { name: "Session views" }).filter({ visible: true })
      await press(views.getByRole("button", { name: view }), "keyboard")
      await expect(views.getByRole("button", { name: view })).toHaveAttribute("aria-current", "page")
      const open = openInInspector(page)
      const anchor = await open.boundingBox()
      await press(open, "keyboard")
      const selected = inspector(page).getByRole("tab", { name: view })
      await expect(selected).toHaveAttribute("aria-selected", "true")
      await expect(inspector(page).locator("header")).toContainText(WORKTREE_TITLE)
      await expect(selected).toBeFocused()

      await composer.click()
      await expect(composer).toBeFocused()
      await command(page, `pin-${width}-${view}`, { type: "chat.setPin", chatId: chatOf(WORKTREE_TITLE), pinned: true })
      await expect(page.getByRole("banner", { name: WORKTREE_TITLE }).filter({ visible: true }).getByRole("button", { name: "Unpin" })).toBeVisible()
      await expect(composer).toBeFocused()
      await command(page, `unpin-${width}-${view}`, { type: "chat.setPin", chatId: chatOf(WORKTREE_TITLE), pinned: false })
      await expect(page.getByRole("banner", { name: WORKTREE_TITLE }).filter({ visible: true }).getByRole("button", { name: "Pin" })).toBeVisible()
      await expect(composer).toBeFocused()

      await press(open, "keyboard")
      await expect(selected).toBeFocused()
      await press(inspector(page).getByRole("button", { name: "Close inspector" }), "keyboard")
      await expect(inspector(page)).toHaveCount(0)
      await expect(composer).toBeFocused()
      await expect(composer).toHaveText(DRAFT)
      await expect(views.getByRole("button", { name: view })).toHaveAttribute("aria-current", "page")
      expect((await open.boundingBox())?.y).toBe(anchor?.y)
      await context.close()
    }
  })
}
