import { test, expect, type Page } from "@playwright/test"
import { execFileSync } from "node:child_process"
import { writeFile } from "node:fs/promises"
import { join } from "node:path"
import { bootKanna, type KannaBoot } from "#e2e/boot.ts"
import { fixtureSessions, seedWorkspace } from "#e2e/workspace-fixture.ts"
import { wsCommand } from "#e2e/ws-command.ts"

const PIXEL_PNG = "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8DwHwAFBQIAX8jx0gAAAABJRU5ErkJggg=="
const LONG_LINE = `export const RAIL_NOTE = "${"the rail keeps its width while the inspector is open ".repeat(6).trim()}"`

let boot: KannaBoot | undefined
let chatId = ""

function git(cwd: string, args: string[]) {
  execFileSync("git", args, {
    cwd,
    stdio: "ignore",
    env: { PATH: process.env.PATH ?? "", HOME: cwd, GIT_TERMINAL_PROMPT: "0", GIT_CONFIG_NOSYSTEM: "1", GIT_AUTHOR_NAME: "Fixture", GIT_AUTHOR_EMAIL: "fixture@example.invalid", GIT_COMMITTER_NAME: "Fixture", GIT_COMMITTER_EMAIL: "fixture@example.invalid" },
  })
}

test.beforeAll(async ({ browser }) => {
  boot = await bootKanna({ seed: async (home) => {
    await seedWorkspace(home, 0)
    const repo = join(home, "work/alpha/kanna-app")
    await writeFile(join(repo, "rail.ts"), "export const RAIL = 1\n")
    git(repo, ["init", "-q", "-b", "main"])
    git(repo, ["add", "."])
    git(repo, ["commit", "-q", "-m", "fixture: initial"])
    await writeFile(join(repo, "rail.ts"), `export const RAIL = 2\n${LONG_LINE}\n`)
    await writeFile(join(repo, "logo.png"), Buffer.from(PIXEL_PNG, "base64"))
  } })
  const page = await browser.newPage()
  await page.goto(boot.baseUrl)
  await page.waitForSelector("[data-sidebar]", { state: "attached" })
  const [session] = fixtureSessions(0)
  const imported = JSON.parse(await wsCommand(page, "import", { type: "sessions.importClaudeSession", sessionIds: [session?.id] }))
  chatId = imported.result?.results?.[0]?.chatId ?? ""
  await page.close()
  if (!chatId) throw new Error(`import failed: ${JSON.stringify(imported)}`)
})

test.afterAll(async () => {
  await boot?.stop()
})

async function openChanges(page: Page) {
  if (!boot) throw new Error("boot failed")
  await page.setViewportSize({ width: 1440, height: 900 })
  await page.goto(`${boot.baseUrl}/chat/${chatId}`)
  await page.locator("[contenteditable='true']").first().waitFor()
  await page.keyboard.press("ControlOrMeta+b")
  await page.getByRole("tab", { name: "Changes", exact: true }).click()
  const changes = page.getByRole("button", { name: "Changes", exact: true }).last()
  await changes.waitFor()
  await changes.click()
  await expect(page.getByText("2 files")).toBeVisible()
}

async function box(page: Page, text: string) {
  const found = await page.getByText(text, { exact: false }).first().boundingBox()
  if (!found) throw new Error(`${text} is not laid out`)
  return found
}

test("the diff switches between unified and side-by-side, wraps long lines on request, and an image change shows the new image", async ({ page }) => {
  await openChanges(page)
  await page.getByText("rail.ts", { exact: true }).click()
  await expect(page.getByText("RAIL = 2").first()).toBeVisible()

  await page.getByRole("button", { name: "Unified diff" }).click()
  const oldUnified = await box(page, "RAIL = 1")
  const newUnified = await box(page, "RAIL = 2")
  expect(newUnified.y).toBeGreaterThan(oldUnified.y + 4)
  expect(Math.abs(newUnified.x - oldUnified.x)).toBeLessThan(4)

  await page.getByRole("button", { name: "Side-by-side diff" }).click()
  await expect.poll(async () => (await box(page, "RAIL = 2")).x).toBeGreaterThan(oldUnified.x + 100)
  const oldSplit = await box(page, "RAIL = 1")
  const newSplit = await box(page, "RAIL = 2")
  expect(Math.abs(newSplit.y - oldSplit.y)).toBeLessThan(4)

  await page.getByRole("button", { name: "Unified diff" }).click()
  const long = page.getByText("the rail keeps its width", { exact: false }).first()
  const wrap = page.getByRole("button", { name: /word wrap$/ })
  if ((await wrap.getAttribute("aria-label")) === "Disable word wrap") await wrap.click()
  await expect(page.getByRole("button", { name: "Enable word wrap" })).toBeVisible()
  const scrollingHeight = (await long.boundingBox())?.height ?? 0
  await page.getByRole("button", { name: "Enable word wrap" }).click()
  await expect(page.getByRole("button", { name: "Disable word wrap" })).toBeVisible()
  await expect.poll(async () => (await long.boundingBox())?.height ?? 0).toBeGreaterThan(scrollingHeight * 1.8)

  await page.getByText("logo.png", { exact: true }).click()
  const image = page.locator("img[alt='logo.png']").first()
  await expect(image).toBeVisible()
  await expect.poll(() => image.evaluate((element) => element instanceof HTMLImageElement && element.complete ? element.naturalWidth : 0)).toBe(1)
})
