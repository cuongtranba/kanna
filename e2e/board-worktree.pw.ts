import { test, expect, type Page } from "@playwright/test"
import { execFileSync } from "node:child_process"
import { existsSync, realpathSync } from "node:fs"
import { join } from "node:path"
import { bootKanna, type KannaBoot } from "#e2e/boot.ts"
import { seedWorkspace } from "#e2e/workspace-fixture.ts"
import { wsCommand } from "#e2e/ws-command.ts"

const GIT_ENV = { GIT_TERMINAL_PROMPT: "0", GIT_AUTHOR_NAME: "Fixture", GIT_AUTHOR_EMAIL: "fixture@example.invalid", GIT_COMMITTER_NAME: "Fixture", GIT_COMMITTER_EMAIL: "fixture@example.invalid" }
const ALPHA_CARD = "Rename the rail sections"
const BETA_CARD = "Ship the rail to the beta checkout"
const DONE_CARD = "Close out the rail rename"

let boot: KannaBoot | undefined
let alphaId = ""
let betaId = ""
let stackId = ""
let alphaBoard = ""
let stackBoard = ""
let alphaDone = ""
let doneCard = ""

function git(cwd: string, args: string[]): string {
  return execFileSync("git", args, { cwd, stdio: ["ignore", "pipe", "ignore"], env: { ...process.env, ...GIT_ENV } }).toString().trim()
}

async function command(page: Page, id: string, body: object): Promise<Record<string, unknown>> {
  const envelope = JSON.parse(await wsCommand(page, id, body))
  if (envelope.type !== "ack") throw new Error(`${id} failed: ${JSON.stringify(envelope)}`)
  return envelope.result ?? {}
}

async function seedBoard(page: Page, ownerKind: "project" | "stack", ownerId: string, title: string) {
  const boardId = String((await command(page, `board-${title}`, { type: "board.create", ownerKind, ownerId, title })).id ?? "")
  const todo = String((await command(page, `todo-${title}`, { type: "board.column.create", boardId, title: "To do" })).id ?? "")
  const doing = String((await command(page, `doing-${title}`, { type: "board.column.create", boardId, title: "In progress", afterColumnId: todo })).id ?? "")
  const done = String((await command(page, `done-${title}`, { type: "board.column.create", boardId, title: "Done", afterColumnId: doing })).id ?? "")
  await command(page, `todo-kind-${title}`, { type: "board.column.update", columnId: todo, semantic: "start" })
  await command(page, `doing-kind-${title}`, { type: "board.column.update", columnId: doing, semantic: "active" })
  await command(page, `done-kind-${title}`, { type: "board.column.update", columnId: done, semantic: "done" })
  return { boardId, todo, done }
}

function worktrees(repo: string): string[] {
  return git(repo, ["worktree", "list", "--porcelain"]).split("\n").flatMap((line) => (line.startsWith("worktree ") ? [line.slice("worktree ".length)] : []))
}

test.beforeAll(async ({ browser }) => {
  boot = await bootKanna({
    agent: "fixture",
    seed: async (home) => {
      await seedWorkspace(home, 0)
      for (const project of ["work/alpha/kanna-app", "work/beta/kanna-app"]) {
        git(join(home, project), ["init", "-q", "-b", "main"])
        git(join(home, project), ["commit", "-q", "--allow-empty", "-m", "fixture: initial"])
      }
    },
  })
  const page = await browser.newPage()
  await page.goto(boot.baseUrl + "/projects")
  await page.waitForSelector("[data-sidebar]", { state: "attached" })
  const open = async (relative: string) => String((await command(page, `open-${relative}`, { type: "project.open", localPath: join(boot?.kannaHome ?? "", relative) })).projectId ?? "")
  alphaId = await open("work/alpha/kanna-app")
  betaId = await open("work/beta/kanna-app")
  stackId = String((await command(page, "stack", { type: "stack.create", title: "Same-name worktree stack", projectIds: [alphaId, betaId] })).stackId ?? "")
  const alpha = await seedBoard(page, "project", alphaId, "Alpha roadmap")
  alphaBoard = alpha.boardId
  alphaDone = alpha.done
  await command(page, "alpha-card", { type: "board.card.create", boardId: alpha.boardId, columnId: alpha.todo, title: ALPHA_CARD })
  doneCard = String((await command(page, "done-card", { type: "board.card.create", boardId: alpha.boardId, columnId: alpha.todo, title: DONE_CARD })).id ?? "")
  const stack = await seedBoard(page, "stack", stackId, "Platform release")
  stackBoard = stack.boardId
  await command(page, "beta-card", { type: "board.card.create", boardId: stack.boardId, columnId: stack.todo, title: BETA_CARD, projectId: betaId })
  await page.close()
})

test.afterAll(async () => {
  await boot?.stop()
})

async function startWork(page: Page, url: string, cardTitle: string) {
  await page.goto(url)
  await page.getByRole("button", { name: new RegExp(cardTitle) }).first().click()
  const drawer = page.locator('[aria-label="Card detail"]')
  await drawer.getByRole("button", { name: "Start work" }).click()
  await expect(page.getByRole("tab", { name: new RegExp(`Work on this card: ${cardTitle.slice(0, 15)}`) })).toHaveAttribute("aria-selected", "true")
}

test("Start work makes each card's worktree beside its own checkout, even when two checkouts share a folder name, and a second Start work reuses it", async ({ page }) => {
  if (!boot) throw new Error("boot failed")
  const home = realpathSync(boot.kannaHome)
  const alphaRepo = join(home, "work/alpha/kanna-app")
  const betaRepo = join(home, "work/beta/kanna-app")
  await page.setViewportSize({ width: 1440, height: 900 })

  await startWork(page, `${boot.baseUrl}/boards/${alphaId}/${alphaBoard}`, ALPHA_CARD)
  await expect.poll(() => worktrees(alphaRepo).length).toBe(2)
  const alphaWorktree = worktrees(alphaRepo).find((path) => path !== alphaRepo) ?? ""
  expect(alphaWorktree.startsWith(join(home, "work/alpha/.kanna-worktrees/kanna-app/"))).toBe(true)
  expect(worktrees(betaRepo)).toEqual([betaRepo])
  const recent = page.getByRole("region", { name: "Recent sessions" })
  await expect(recent.getByRole("button", { name: /^(?!(Fork|Archive) chat: ).*Work on this card: Rename the rail .*kanna-app · alpha/ })).toHaveCount(1)

  await startWork(page, `${boot.baseUrl}/boards/stack/${stackId}/${stackBoard}`, BETA_CARD)
  await expect.poll(() => worktrees(betaRepo).length).toBe(2)
  const betaWorktree = worktrees(betaRepo).find((path) => path !== betaRepo) ?? ""
  expect(betaWorktree.startsWith(join(home, "work/beta/.kanna-worktrees/kanna-app/"))).toBe(true)
  expect(worktrees(alphaRepo)).toHaveLength(2)
  await expect(recent.getByRole("button", { name: /^(?!(Fork|Archive) chat: ).*Work on this card: Ship the rail .*kanna-app · beta/ })).toHaveCount(1)

  await page.goto(`${boot.baseUrl}/boards/${alphaId}/${alphaBoard}`)
  await page.getByRole("button", { name: new RegExp(ALPHA_CARD) }).first().click()
  await expect(page.locator('[aria-label="Card detail"]').getByRole("button", { name: "Open chat" })).toBeVisible()
  expect(worktrees(alphaRepo)).toHaveLength(2)
})

test("a card moved to Done asks what to do with its worktree, offering Merge, Discard and Leave it, and Leave it keeps the worktree", async ({ page }) => {
  if (!boot) throw new Error("boot failed")
  const alphaRepo = join(realpathSync(boot.kannaHome), "work/alpha/kanna-app")
  const before = new Set(worktrees(alphaRepo))
  await page.setViewportSize({ width: 1440, height: 900 })
  await startWork(page, `${boot.baseUrl}/boards/${alphaId}/${alphaBoard}`, DONE_CARD)
  await expect.poll(() => worktrees(alphaRepo).length).toBe(before.size + 1)
  const worktree = worktrees(alphaRepo).find((path) => !before.has(path)) ?? ""
  expect(worktree).toContain("close-out-the-rail-rename")
  await command(page, "to-done", { type: "board.card.move", cardId: doneCard, toColumnId: alphaDone, aboveCardId: null, belowCardId: null })
  await page.goto(`${boot.baseUrl}/boards/${alphaId}/${alphaBoard}`)
  await page.getByRole("button", { name: new RegExp(DONE_CARD) }).first().click()
  const drawer = page.locator('[aria-label="Card detail"]')
  await expect(drawer).toContainText("This card is done. What should happen to")
  for (const name of ["Merge", "Discard worktree", "Leave it"]) await expect(drawer.getByRole("button", { name, exact: true })).toBeVisible()
  await drawer.getByRole("button", { name: "Leave it", exact: true }).click()
  await expect(drawer.getByRole("button", { name: "Discard worktree", exact: true })).toHaveCount(0)
  expect(existsSync(worktree)).toBe(true)
  expect(worktrees(alphaRepo)).toContain(worktree)
})
