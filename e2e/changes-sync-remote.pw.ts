import { test, expect, type Page, type WebSocketRoute } from "@playwright/test"
import { execFileSync } from "node:child_process"
import { existsSync } from "node:fs"
import { join } from "node:path"
import { bootKanna, type KannaBoot } from "#e2e/boot.ts"
import { fixtureSessions, seedWorkspace } from "#e2e/workspace-fixture.ts"
import { wsCommand } from "#e2e/ws-command.ts"

const ALPHA_TITLE = "Review sidebar layout for the session rail"
const BETA_TITLE = "Review sidebar spacing on mobile"
const GIT_ENV = { GIT_TERMINAL_PROMPT: "0", GIT_AUTHOR_NAME: "Fixture", GIT_AUTHOR_EMAIL: "fixture@example.invalid", GIT_COMMITTER_NAME: "Fixture", GIT_COMMITTER_EMAIL: "fixture@example.invalid" }

let boot: KannaBoot | undefined
const chats: Record<"alpha" | "beta", string> = { alpha: "", beta: "" }

function git(cwd: string, args: string[]): string {
  return execFileSync("git", args, { cwd, stdio: ["ignore", "pipe", "ignore"], env: { ...process.env, ...GIT_ENV } }).toString().trim()
}

function seedTrackedCheckout(repo: string, name: string) {
  git(repo, ["init", "-q", "-b", "main"])
  git(repo, ["commit", "-q", "--allow-empty", "-m", "fixture: base"])
  git(repo, ["remote", "add", "origin", `https://git.invalid/kanna-fixture/${name}.git`])
  const remoteOnly = git(repo, ["commit-tree", "HEAD^{tree}", "-p", "HEAD", "-m", "fixture: remote only"])
  git(repo, ["update-ref", "refs/remotes/origin/main", remoteOnly])
  git(repo, ["commit", "-q", "--allow-empty", "-m", "fixture: local only"])
  git(repo, ["branch", "-q", "--set-upstream-to=origin/main", "main"])
}

function repoState(repo: string) {
  return {
    head: git(repo, ["rev-parse", "HEAD"]),
    upstream: git(repo, ["rev-parse", "refs/remotes/origin/main"]),
    reflog: git(repo, ["reflog", "--format=%H"]),
    fetchHead: existsSync(join(repo, ".git", "FETCH_HEAD")),
  }
}

interface HeldSync { id: string; command: { type: string; chatId: string; action: string } }

async function holdSyncCommands(page: Page) {
  const held: HeldSync[] = []
  let client: WebSocketRoute | undefined
  await page.routeWebSocket(/\/ws$/, (socket) => {
    client = socket
    const server = socket.connectToServer()
    socket.onMessage((message) => {
      const envelope = JSON.parse(typeof message === "string" ? message : message.toString())
      if (envelope.type === "command" && envelope.command?.type === "chat.syncBranch") {
        held.push({ id: envelope.id, command: envelope.command })
        return
      }
      server.send(message)
    })
    server.onMessage((message) => socket.send(message))
  })
  const answer = (sync: HeldSync, result: object) => {
    if (!client) throw new Error("socket not routed")
    client.send(JSON.stringify({ v: 1, type: "ack", id: sync.id, result: { action: sync.command.action, ...result } }))
  }
  return { held, answer }
}

test.beforeAll(async ({ browser }) => {
  boot = await bootKanna({
    seed: async (home) => {
      await seedWorkspace(home, 0)
      seedTrackedCheckout(join(home, "work/alpha/kanna-app"), "alpha")
      seedTrackedCheckout(join(home, "work/beta/kanna-app"), "beta")
    },
  })
  const page = await browser.newPage()
  await page.goto(boot.baseUrl)
  await page.waitForSelector("[data-sidebar]", { state: "attached" })
  const sessions = fixtureSessions(0)
  const imported = JSON.parse(await wsCommand(page, "import", { type: "sessions.importClaudeSession", sessionIds: sessions.map((session) => session.id) }))
  const results: Array<{ chatId?: string }> = imported.result?.results ?? []
  chats.alpha = results[sessions.findIndex((session) => session.title === ALPHA_TITLE)]?.chatId ?? ""
  chats.beta = results[sessions.findIndex((session) => session.title === BETA_TITLE)]?.chatId ?? ""
  await page.close()
  if (!chats.alpha || !chats.beta) throw new Error("import failed")
})

test.afterAll(async () => {
  await boot?.stop()
})

async function openChanges(page: Page, chatId: string) {
  await page.goto(`${boot?.baseUrl}/chat/${chatId}`)
  await page.getByRole("textbox", { name: "Session input" }).click()
  await page.keyboard.press("ControlOrMeta+b")
  const inspector = page.getByRole("region", { name: "Inspector" })
  await inspector.getByRole("tab", { name: "Changes" }).click()
  return inspector
}

test("with a configured remote the toolbar offers Pull and Push for the open checkout, and a press sends one sync for that chat only, held before the server so git never runs", async ({ page }) => {
  if (!boot) throw new Error("boot failed")
  const alphaRepo = join(boot.kannaHome, "work/alpha/kanna-app")
  const before = repoState(alphaRepo)
  const { held, answer } = await holdSyncCommands(page)
  await page.setViewportSize({ width: 1440, height: 900 })
  const inspector = await openChanges(page, chats.alpha)
  const pull = inspector.getByRole("button", { name: /^Pull/ })
  const push = inspector.getByRole("button", { name: /^Push 1$/ })
  await expect(pull).toHaveText("Pull1")
  await expect(push).toBeVisible()
  await expect(inspector.getByRole("button", { name: "Push to GitHub" })).toHaveCount(0)

  await push.evaluate((button) => {
    if (!(button instanceof HTMLButtonElement)) throw new Error("Push is not a button")
    button.click()
    button.click()
  })
  await expect.poll(() => held.length).toBe(1)
  expect(held[0]?.command).toEqual({ type: "chat.syncBranch", chatId: chats.alpha, action: "push" })
  await expect(push).toBeDisabled()
  await expect(pull).toBeDisabled()

  answer(held[0] as HeldSync, { ok: false, title: "Push failed", message: "Synthetic refusal for the fixture checkout.", snapshotChanged: false })
  const dialog = page.getByRole("alertdialog").or(page.getByRole("dialog"))
  await expect(dialog).toContainText("Synthetic refusal for the fixture checkout.")
  await expect(dialog.getByRole("heading")).toHaveText("Push failed")
  await dialog.getByRole("button", { name: "OK" }).click()
  await expect(push).toBeEnabled()
  expect(held).toHaveLength(1)
  expect(repoState(alphaRepo)).toEqual(before)
})

test("a sync result that arrives after the Inspector moved to another checkout leaves that checkout idle and names the checkout it came from", async ({ page }) => {
  if (!boot) throw new Error("boot failed")
  const alphaRepo = join(boot.kannaHome, "work/alpha/kanna-app")
  const betaRepo = join(boot.kannaHome, "work/beta/kanna-app")
  const before = { alpha: repoState(alphaRepo), beta: repoState(betaRepo) }
  const { held, answer } = await holdSyncCommands(page)
  await page.setViewportSize({ width: 1440, height: 900 })
  const inspector = await openChanges(page, chats.alpha)
  await inspector.getByRole("button", { name: /^Pull/ }).click()
  await expect.poll(() => held.length).toBe(1)
  expect(held[0]?.command).toEqual({ type: "chat.syncBranch", chatId: chats.alpha, action: "pull" })

  await page.locator("[data-sidebar]").getByText(BETA_TITLE).first().click()
  await expect(page).toHaveURL(new RegExp(`/chat/${chats.beta}`))
  await expect(page.getByRole("heading", { name: BETA_TITLE }).filter({ visible: true })).toBeVisible()
  await page.getByRole("textbox", { name: "Session input" }).click()
  await page.keyboard.press("ControlOrMeta+b")
  await inspector.getByRole("tab", { name: "Changes" }).click()
  await expect(inspector).toContainText("kanna-app · beta")
  const betaPull = inspector.getByRole("button", { name: /^Pull/ })
  await expect(betaPull).toBeEnabled()

  answer(held[0] as HeldSync, { ok: false, title: "Pull failed", message: "Synthetic refusal for the alpha checkout.", snapshotChanged: false })
  const dialog = page.getByRole("alertdialog").or(page.getByRole("dialog"))
  await expect(dialog).toContainText("Synthetic refusal for the alpha checkout.")
  await expect(dialog.getByRole("heading")).toHaveText("Pull failed in kanna-app · alpha (main checkout)")
  await dialog.getByRole("button", { name: "OK" }).click()
  await expect(inspector).toContainText("kanna-app · beta")
  await expect(betaPull).toBeEnabled()
  expect(held).toHaveLength(1)
  expect({ alpha: repoState(alphaRepo), beta: repoState(betaRepo) }).toEqual(before)
})
