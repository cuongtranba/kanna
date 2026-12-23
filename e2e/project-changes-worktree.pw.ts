import { test, expect, type Page } from "@playwright/test"
import { execFileSync } from "node:child_process"
import { mkdir, writeFile } from "node:fs/promises"
import { join } from "node:path"
import { bootKanna, type KannaBoot } from "#e2e/boot.ts"
import { wsCommand } from "#e2e/ws-command.ts"

const WORKTREE_TITLE = "Sort the rail by activity"
const MAIN_TITLES = ["Review the rail spacing", "Check the rail contrast"]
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

async function openChanges(page: Page) {
  if (!boot) throw new Error("boot failed")
  await page.goto(`${boot.baseUrl}/projects/${projectId}/changes`)
  await expect(page.locator("[data-file-change='Sidebar.tsx'] code").first()).toBeVisible({ timeout: 20_000 })
}

test.beforeAll(async ({ browser }) => {
  boot = await bootKanna({
    agent: "fixture",
    seed: async (home) => {
      const repo = repoOf(home)
      await mkdir(repo, { recursive: true })
      await writeFile(join(repo, "Sidebar.tsx"), "groupByProject(sessions)\n")
      await writeFile(join(repo, "rail.ts"), "export const RAIL = 1\n")
      git(repo, ["init", "-q", "-b", "main"])
      git(repo, ["add", "."])
      git(repo, ["commit", "-q", "-m", "fixture: initial"])
      await mkdir(join(home, "worktrees"), { recursive: true })
      git(repo, ["worktree", "add", "-q", "-b", BRANCH, worktreeOf(home)])
      await writeFile(join(worktreeOf(home), "Sidebar.tsx"), "sortByActivity(sessions)\n")
      await writeFile(join(repo, "rail.ts"), "export const RAIL = 2\n")
    },
  })
  const page = await browser.newPage()
  await page.goto(boot.baseUrl)
  await page.waitForSelector("[data-sidebar]", { state: "attached" })
  projectId = String((await command(page, "open", { type: "project.open", localPath: repoOf(boot.kannaHome) })).projectId ?? "")
  for (const title of [WORKTREE_TITLE, ...MAIN_TITLES]) {
    const binding = title === WORKTREE_TITLE ? { stackBindings: [{ projectId, worktreePath: worktreeOf(boot.kannaHome), role: "primary" }] } : {}
    const chatId = String((await command(page, `create-${title}`, { type: "chat.create", projectId, ...binding })).chatId ?? "")
    await command(page, `rename-${title}`, { type: "chat.rename", chatId, title })
    await command(page, `send-${title}`, { type: "chat.send", chatId, content: title, provider: "claude" })
    chats.set(title, chatId)
    await page.goto(`${boot.baseUrl}/chat/${chatId}`)
    await expect(page.getByText(`Fixture agent reply: ${title}`).first()).toBeAttached({ timeout: 30_000 })
  }
  await page.close()
})

test.afterAll(async () => {
  await boot?.stop()
})

for (const viewport of [{ width: 1440, height: 900 }, { width: 390, height: 844 }]) {
  test(`a session working alone in its worktree gets a card with the file's first removed and added lines, and Open session opens that session at ${viewport.width}px`, async ({ page }) => {
    if (!boot) throw new Error("boot failed")
    await page.setViewportSize(viewport)
    await openChanges(page)
    const card = page.locator("[data-file-change='Sidebar.tsx']")
    await expect(card).toHaveCount(1)
    await expect(card).toHaveAttribute("data-session", chatOf(WORKTREE_TITLE))
    await expect(card.getByText("groupByProject(sessions)")).toBeVisible()
    await expect(card.getByText("sortByActivity(sessions)")).toBeVisible()
    await card.getByRole("button", { name: `Open session ${WORKTREE_TITLE}` }).click()
    await expect(page).toHaveURL(`${boot.baseUrl}/chat/${chatOf(WORKTREE_TITLE)}`)
  })
}

test("sessions that share the main checkout get no file card, so a change there is never credited to one of them", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 })
  await openChanges(page)
  await expect(page.locator("[data-file-change='rail.ts']")).toHaveCount(0)
  for (const title of MAIN_TITLES) {
    await expect(page.locator(`[data-file-change][data-session='${chatOf(title)}']`)).toHaveCount(0)
    await expect(page.getByRole("button", { name: `Review changes from ${title}` })).toBeVisible()
  }
})
