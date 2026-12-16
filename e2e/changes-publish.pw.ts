import { test, expect } from "@playwright/test"
import { execFileSync } from "node:child_process"
import { join } from "node:path"
import { bootKanna, type KannaBoot } from "./boot"
import { fixtureAgentLog } from "./fixture-agent"
import { fixtureSessions, seedWorkspace } from "./workspace-fixture"
import { wsCommand } from "./ws-command"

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
  await page.getByRole("textbox", { name: "Chat input" }).click()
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
