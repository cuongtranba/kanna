import { test, expect, type Page } from "@playwright/test"
import { execFileSync } from "node:child_process"
import { mkdir, writeFile } from "node:fs/promises"
import { join } from "node:path"
import { bootKanna, type KannaBoot } from "#e2e/boot.ts"
import { fixtureSessions, seedWorkspace } from "#e2e/workspace-fixture.ts"
import { wsCommand } from "#e2e/ws-command.ts"

const ALPHA_TITLE = "Review sidebar layout for the session rail"
const BETA_TITLE = "Review sidebar spacing on mobile"
const SUMMARY = "fixture: commit the rail and its helper"

let boot: KannaBoot | undefined
const chatIds = new Map<string, string>()

const GIT_ENV = { GIT_TERMINAL_PROMPT: "0", GIT_AUTHOR_NAME: "Fixture", GIT_AUTHOR_EMAIL: "fixture@example.invalid", GIT_COMMITTER_NAME: "Fixture", GIT_COMMITTER_EMAIL: "fixture@example.invalid" }

function git(cwd: string, args: string[]): string {
  return execFileSync("git", args, { cwd, stdio: ["ignore", "pipe", "ignore"], env: { ...process.env, ...GIT_ENV } }).toString().trim()
}

async function seedRepository(home: string, project: string) {
  const repo = join(home, project)
  const remote = join(home, "remotes", `${project.replaceAll("/", "-")}.git`)
  await mkdir(remote, { recursive: true })
  git(remote, ["init", "-q", "--bare", "-b", "main"])
  await writeFile(join(repo, "rail.ts"), "export const RAIL = 1\n")
  git(repo, ["init", "-q", "-b", "main"])
  git(repo, ["add", "."])
  git(repo, ["commit", "-q", "-m", "fixture: initial"])
  git(repo, ["remote", "add", "origin", remote])
  git(repo, ["push", "-q", "-u", "origin", "main"])
  await writeFile(join(repo, "rail.ts"), "export const RAIL = 2\n")
  await writeFile(join(repo, "helper.ts"), "export const HELPER = true\n")
  await writeFile(join(repo, "scratch.ts"), "export const SCRATCH = true\n")
}

test.beforeAll(async ({ browser }) => {
  boot = await bootKanna({
    seed: async (home) => {
      await seedWorkspace(home, 0)
      await seedRepository(home, "work/alpha/kanna-app")
      await seedRepository(home, "work/beta/kanna-app")
    },
  })
  const page = await browser.newPage()
  await page.goto(boot.baseUrl)
  await page.waitForSelector("[data-sidebar]", { state: "attached" })
  const sessions = fixtureSessions(0)
  const imported = JSON.parse(await wsCommand(page, "import", { type: "sessions.importClaudeSession", sessionIds: sessions.map((session) => session.id) }))
  const results: Array<{ chatId?: string }> = imported.result?.results ?? []
  sessions.forEach((session, index) => {
    const chatId = results[index]?.chatId
    if (chatId) chatIds.set(session.title, chatId)
  })
  await page.close()
})

test.afterAll(async () => {
  await boot?.stop()
})

function fileHeader(page: Page, path: string) {
  return page.locator("[class*='group/header']").filter({ hasText: new RegExp(`^${path.replace(".", "\\.")}`) })
}

async function openChanges(page: Page, title: string) {
  if (!boot) throw new Error("boot failed")
  await page.goto(`${boot.baseUrl}/chat/${chatIds.get(title)}`)
  await page.getByRole("textbox", { name: "Session input" }).click()
  await page.keyboard.press("ControlOrMeta+b")
  const inspector = page.getByRole("region", { name: "Inspector" })
  await inspector.getByRole("tab", { name: "Changes" }).click()
  await inspector.getByRole("tabpanel", { name: "Changes" }).getByRole("button", { name: "Changes", exact: true }).click()
  await expect(fileHeader(page, "scratch.ts")).toBeVisible()
  return inspector
}

test("staging two of three files and choosing Commit only commits exactly those files locally and pushes nothing", async ({ page }) => {
  if (!boot) throw new Error("boot failed")
  await page.setViewportSize({ width: 1440, height: 900 })
  const repo = join(boot.kannaHome, "work/alpha/kanna-app")
  const pushedBefore = git(repo, ["rev-parse", "origin/main"])
  await openChanges(page, ALPHA_TITLE)
  await expect(page.getByText("3 files")).toBeVisible()

  await fileHeader(page, "scratch.ts").getByRole("button", { name: "Exclude file from commit" }).click()
  await expect(fileHeader(page, "scratch.ts").getByRole("button", { name: "Include file in commit" })).toHaveAttribute("aria-pressed", "false")
  await expect(page.getByText("2 files")).toBeVisible()

  await page.getByPlaceholder("Commit message (override)").fill(SUMMARY)
  await page.getByRole("button", { name: /^Commit & push to/ }).click({ button: "right" })
  await page.getByRole("menuitem", { name: "Commit only" }).click()

  await expect.poll(() => git(repo, ["log", "-1", "--format=%s"])).toBe(SUMMARY)
  expect(git(repo, ["show", "--name-only", "--format=", "HEAD"]).split("\n").sort()).toEqual(["helper.ts", "rail.ts"])
  expect(git(repo, ["status", "--porcelain"])).toBe("?? scratch.ts")
  expect(git(repo, ["rev-parse", "origin/main"])).toBe(pushedBefore)
  await expect(fileHeader(page, "rail.ts")).toHaveCount(0)
  await expect(fileHeader(page, "scratch.ts")).toBeVisible()
})

test("a file left out of the commit in one session's checkout is still included when another session's checkout shows a file at the same path", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 })
  await openChanges(page, BETA_TITLE)
  await expect(page.getByText("3 files")).toBeVisible()
  await fileHeader(page, "rail.ts").getByRole("button", { name: "Exclude file from commit" }).click()
  await expect(page.getByText("2 files")).toBeVisible()

  await page.getByRole("button", { name: new RegExp(`^${ALPHA_TITLE}`) }).first().click()
  await expect(page.getByRole("tab", { name: ALPHA_TITLE })).toHaveAttribute("aria-selected", "true")
  const inspector = page.getByRole("region", { name: "Inspector" })
  if (!(await inspector.isVisible())) {
    await page.getByRole("textbox", { name: "Session input" }).filter({ visible: true }).first().click()
    await page.keyboard.press("ControlOrMeta+b")
  }
  await expect(inspector.locator("header")).toContainText("kanna-app · alpha")
  await inspector.getByRole("tab", { name: "Changes" }).click()
  await inspector.getByRole("tabpanel", { name: "Changes" }).getByRole("button", { name: "Changes", exact: true }).click()
  await expect(fileHeader(page, "scratch.ts")).toBeVisible()
  await expect(fileHeader(page, "scratch.ts").getByRole("button", { name: "Exclude file from commit" })).toHaveAttribute("aria-pressed", "true")
  await expect(page.getByText("1 files")).toBeVisible()
})
