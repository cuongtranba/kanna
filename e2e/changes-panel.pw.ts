import { test, expect, type Page } from "@playwright/test"
import { execFileSync } from "node:child_process"
import { writeFile } from "node:fs/promises"
import { join } from "node:path"
import { bootKanna, type KannaBoot } from "#e2e/boot.ts"
import { fixtureSessions, seedWorkspace } from "#e2e/workspace-fixture.ts"
import { wsCommand } from "#e2e/ws-command.ts"

const SESSIONS = fixtureSessions(0)
const ALPHA_TITLE = "Review sidebar layout for the session rail"

let boot: KannaBoot | undefined
let alphaChatId = ""

function git(cwd: string, args: string[]) {
  execFileSync("git", args, {
    cwd,
    stdio: "ignore",
    env: { ...process.env, GIT_TERMINAL_PROMPT: "0", GIT_AUTHOR_NAME: "Fixture", GIT_AUTHOR_EMAIL: "fixture@example.invalid", GIT_COMMITTER_NAME: "Fixture", GIT_COMMITTER_EMAIL: "fixture@example.invalid" },
  })
}

async function seedRepository(home: string) {
  const repo = join(home, "work/alpha/kanna-app")
  await writeFile(join(repo, "rail.ts"), "export const RAIL = 1\n")
  git(repo, ["init", "-q", "-b", "main"])
  git(repo, ["add", "."])
  git(repo, ["commit", "-q", "-m", "fixture: initial"])
  for (let index = 0; index < 14; index += 1) {
    await writeFile(join(repo, `file-${index}.ts`), `export const VALUE_${index} = ${index}\n`)
  }
  await writeFile(join(repo, "rail.ts"), "export const RAIL = 2\n")
}

test.beforeAll(async ({ browser }) => {
  boot = await bootKanna({ seed: async (home) => {
    await seedWorkspace(home, 0)
    await seedRepository(home)
  } })
  const page = await browser.newPage()
  await page.goto(boot.baseUrl)
  await page.waitForSelector("[data-sidebar]", { state: "attached" })
  const imported = JSON.parse(await wsCommand(page, "import", { type: "sessions.importClaudeSession", sessionIds: SESSIONS.map((session) => session.id) }))
  const results: Array<{ chatId?: string }> = imported.result?.results ?? []
  const index = SESSIONS.findIndex((session) => session.title === ALPHA_TITLE)
  alphaChatId = results[index]?.chatId ?? ""
  await page.close()
  if (!alphaChatId) throw new Error(`import failed: ${JSON.stringify(imported)}`)
})

test.afterAll(async () => {
  await boot?.stop()
})

async function openChanges(page: Page) {
  if (!boot) throw new Error("boot failed")
  await page.goto(`${boot.baseUrl}/chat/${alphaChatId}`)
  await page.locator("[contenteditable='true']").first().waitFor()
  await page.keyboard.press("ControlOrMeta+b")
  await page.getByRole("tab", { name: "Changes", exact: true }).click()
  const changes = page.getByRole("button", { name: "Changes", exact: true }).last()
  await changes.waitFor()
  await changes.click()
  await expect(page.getByText("15 files")).toBeVisible()
}

for (const viewport of [{ width: 1440, height: 900 }, { width: 1024, height: 640 }]) {
  test(`the commit button is fully on screen and clickable at ${viewport.width}×${viewport.height}`, async ({ page }) => {
    await page.setViewportSize(viewport)
    await openChanges(page)
    const commit = page.getByRole("button", { name: /^Generate message for/ })
    await expect(commit).toBeVisible()
    const box = await commit.boundingBox()
    if (!box) throw new Error("commit button has no box")
    expect(box.y).toBeGreaterThanOrEqual(0)
    expect(box.y + box.height).toBeLessThanOrEqual(viewport.height)
    const hit = await page.evaluate(({ x, y }) => document.elementFromPoint(x, y)?.closest("button")?.textContent ?? "", { x: box.x + box.width / 2, y: box.y + box.height / 2 })
    expect(hit).toContain("Generate message for")
  })

  test(`the last changed file scrolls clear of the commit footer at ${viewport.width}×${viewport.height}`, async ({ page }) => {
    await page.setViewportSize(viewport)
    await openChanges(page)
    const message = page.getByPlaceholder("Commit message (override)")
    const list = await page.locator(".overflow-y-auto", { has: page.getByText("file-0.ts", { exact: true }) }).last().elementHandle()
    if (!list) throw new Error("the changed-file list has no element")
    await expect.poll(async () => {
      await list.evaluate((node) => { node.scrollTop = node.scrollHeight })
      return list.evaluate((node) => Math.ceil(node.scrollTop + node.clientHeight) >= node.scrollHeight && [...node.querySelectorAll("*")].some((element) => element.childElementCount === 0 && element.textContent?.trim() === "rail.ts"))
    }).toBe(true)
    const footerTop = (await message.boundingBox())?.y ?? 0
    const lastRowBottom = await list.evaluate((node) => Math.max(...[...node.querySelectorAll("*")].filter((element) => element.childElementCount === 0 && /^(rail|file-\d+)\.ts$/.test(element.textContent?.trim() ?? "")).map((element) => element.getBoundingClientRect().bottom)))
    expect(lastRowBottom).toBeGreaterThan(0)
    expect(lastRowBottom).toBeLessThanOrEqual(footerTop)
  })
}

test("an Inspector pane beside a page that is not a session says there is no session instead of loading, and the page header keeps its text readable", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 })
  await openChanges(page)
  await page.getByRole("tab", { name: new RegExp(`^${ALPHA_TITLE}`) }).click()
  await page.getByRole("button", { name: "Projects", exact: true }).first().click()
  await expect(page.getByRole("tab", { name: /^Inspector/ })).toBeVisible()
  await expect(page.getByRole("heading", { name: "Projects", level: 1 })).toBeVisible()
  await expect(page.getByRole("status").filter({ hasText: "Open a session to review its changes" })).toBeVisible()
  await expect(page.getByText("Loading this session's checkout")).toHaveCount(0)
  const search = page.getByRole("searchbox", { name: "Search projects and folders" })
  const box = await search.boundingBox()
  if (!box) throw new Error("project search has no box")
  expect(box.width).toBeGreaterThan(200)
})

test("the Changes header names the repository, the checkout and the branch where commits will land", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 })
  await openChanges(page)
  const checkout = page.locator("[data-checkout-label]")
  await expect(checkout).toContainText("kanna-app · alpha")
  await expect(checkout).toContainText("main checkout")
  await expect(page.getByRole("button", { name: /^Generate message for/ })).toContainText("main")
})

test("at 390 px the Changes and History switch sits between the file count and the diff view buttons without covering either", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 })
  await openChanges(page)
  const box = async (locator: ReturnType<Page["locator"]>) => {
    const found = await locator.boundingBox()
    if (!found) throw new Error("missing box")
    return found
  }
  const count = await box(page.getByText("15 files").filter({ visible: true }))
  const history = await box(page.getByText("History", { exact: true }).filter({ visible: true }))
  const unified = await box(page.getByRole("button", { name: "Unified diff" }).filter({ visible: true }))
  const changes = await box(page.getByText("Changes", { exact: true }).filter({ visible: true }).last())
  expect(count.x + count.width).toBeLessThanOrEqual(changes.x)
  expect(history.x + history.width).toBeLessThanOrEqual(unified.x)
})
