import { test, expect } from "@playwright/test"
import { execFileSync } from "node:child_process"
import { existsSync } from "node:fs"
import { join } from "node:path"
import { bootKanna, type KannaBoot } from "#e2e/boot.ts"
import { fixtureAgentLog } from "#e2e/fixture-agent/index.ts"
import { fixtureSessions, seedWorkspace } from "#e2e/workspace-fixture.ts"
import { wsCommand } from "#e2e/ws-command.ts"

const ALPHA_TITLE = "Review sidebar layout for the session rail"
const GIT_ENV = { GIT_TERMINAL_PROMPT: "0", GIT_AUTHOR_NAME: "Fixture", GIT_AUTHOR_EMAIL: "fixture@example.invalid", GIT_COMMITTER_NAME: "Fixture", GIT_COMMITTER_EMAIL: "fixture@example.invalid" }

let boot: KannaBoot | undefined
let chatId = ""
let repo = ""

function git(cwd: string, args: string[]): string {
  return execFileSync("git", args, { cwd, stdio: ["ignore", "pipe", "ignore"], env: { ...process.env, ...GIT_ENV } }).toString().trim()
}

test.beforeAll(async ({ browser }) => {
  boot = await bootKanna({
    seed: async (home) => {
      await seedWorkspace(home, 0)
      repo = join(home, "work/alpha/kanna-app")
      git(repo, ["init", "-q", "-b", "main"])
      git(repo, ["commit", "-q", "--allow-empty", "-m", "fixture: initial"])
    },
  })
  const page = await browser.newPage()
  await page.goto(boot.baseUrl)
  await page.waitForSelector("[data-sidebar]", { state: "attached" })
  const sessions = fixtureSessions(0)
  const imported = JSON.parse(await wsCommand(page, "import", { type: "sessions.importClaudeSession", sessionIds: sessions.map((session) => session.id) }))
  const results: Array<{ chatId?: string }> = imported.result?.results ?? []
  chatId = results[sessions.findIndex((session) => session.title === ALPHA_TITLE)]?.chatId ?? ""
  await page.close()
  if (!chatId) throw new Error("import failed")
})

test.afterAll(async () => {
  await boot?.stop()
})

test("Push to GitHub on a project with no remote stops at its dialog: Cancel and Escape close it before anything runs and return focus to the button, no remote is added, and GitHub is never reached", async ({ page }) => {
  if (!boot) throw new Error("boot failed")
  await page.setViewportSize({ width: 1440, height: 900 })
  await page.goto(`${boot.baseUrl}/chat/${chatId}`)
  await page.getByRole("textbox", { name: "Session input" }).click()
  await page.keyboard.press("ControlOrMeta+b")
  const inspector = page.getByRole("region", { name: "Inspector" })
  await inspector.getByRole("tab", { name: "Changes" }).click()
  const push = inspector.getByRole("button", { name: "Push to GitHub" })
  const dialog = page.getByRole("dialog", { name: "Push to GitHub" })

  await push.click()
  await expect(dialog).toContainText("GitHub CLI is not installed.")
  await expect(dialog.getByRole("button", { name: "Push to GitHub" })).toBeDisabled()
  await dialog.getByRole("button", { name: "Cancel" }).click()
  await expect(dialog).toHaveCount(0)

  await push.click()
  await expect(dialog).toBeVisible()
  await page.keyboard.press("Escape")
  await expect(dialog).toHaveCount(0)
  await expect(push).toBeFocused()

  expect(git(repo, ["remote"])).toBe("")
  expect(git(repo, ["rev-list", "--count", "HEAD"])).toBe("1")
  const log = await fixtureAgentLog(boot.kannaHome)
  const gh = log.filter((entry) => entry.command === "gh")
  expect(gh.length).toBeGreaterThan(0)
  expect(gh.every((entry) => entry.kind === "refused" && entry.leaked?.length === 0)).toBe(true)
})

test("with no remote the Changes toolbar offers no Publish, Pull, Push or Fetch, and a push or pull sent anyway stops at the missing upstream before git touches anything", async ({ page }) => {
  if (!boot) throw new Error("boot failed")
  await page.setViewportSize({ width: 1440, height: 900 })
  await page.goto(`${boot.baseUrl}/chat/${chatId}`)
  await page.getByRole("textbox", { name: "Session input" }).click()
  await page.keyboard.press("ControlOrMeta+b")
  const inspector = page.getByRole("region", { name: "Inspector" })
  await inspector.getByRole("tab", { name: "Changes" }).click()
  await expect(inspector.getByRole("button", { name: "Push to GitHub" })).toBeVisible()
  for (const name of ["Publish branch", "Pull", "Push", "Fetch"]) {
    await expect(inspector.getByRole("button", { name, exact: true })).toHaveCount(0)
  }

  const headBefore = git(repo, ["rev-parse", "HEAD"])
  const reflogBefore = git(repo, ["reflog", "--format=%H"])
  for (const action of ["push", "pull"] as const) {
    const envelope = JSON.parse(await wsCommand(page, `sync-${action}`, { type: "chat.syncBranch", chatId, action }))
    expect(envelope.type).toBe("ack")
    expect(envelope.result).toMatchObject({ ok: false, action, message: "This branch does not have an upstream remote branch configured yet." })
  }
  expect(git(repo, ["remote"])).toBe("")
  expect(git(repo, ["rev-parse", "HEAD"])).toBe(headBefore)
  expect(git(repo, ["reflog", "--format=%H"])).toBe(reflogBefore)
  expect(existsSync(join(repo, ".git", "FETCH_HEAD"))).toBe(false)
})
