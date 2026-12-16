import { test, expect } from "@playwright/test"
import { execFileSync } from "node:child_process"
import { join } from "node:path"
import { bootKanna, type KannaBoot } from "./boot"
import { fixtureSessions, seedWorkspace } from "./workspace-fixture"
import { wsCommand } from "./ws-command"

const ALPHA = "kanna-app · alpha"
const BETA = "kanna-app · beta"
const STACK = "Same-name stack"

let boot: KannaBoot | undefined
let firstChatId = ""

function initRepo(cwd: string) {
  const env = { ...process.env, GIT_TERMINAL_PROMPT: "0", GIT_AUTHOR_NAME: "Fixture", GIT_AUTHOR_EMAIL: "fixture@example.invalid", GIT_COMMITTER_NAME: "Fixture", GIT_COMMITTER_EMAIL: "fixture@example.invalid" }
  for (const args of [["init", "-q", "-b", "main"], ["add", "-A"], ["commit", "-q", "--allow-empty", "-m", "fixture: initial"]]) {
    execFileSync("git", args, { cwd, stdio: "ignore", env })
  }
}

test.beforeAll(async ({ browser }) => {
  boot = await bootKanna({
    seed: async (home) => {
      await seedWorkspace(home, 0)
      initRepo(join(home, "work/alpha/kanna-app"))
      initRepo(join(home, "work/beta/kanna-app"))
    },
  })
  const page = await browser.newPage()
  await page.goto(boot.baseUrl)
  await page.waitForSelector("[data-sidebar]", { state: "attached" })
  const sessions = fixtureSessions(0)
  const imported = JSON.parse(await wsCommand(page, "import", { type: "sessions.importClaudeSession", sessionIds: sessions.map((session) => session.id) }))
  const results: Array<{ chatId?: string }> = imported.result?.results ?? []
  firstChatId = results[0]?.chatId ?? ""
  await page.close()
  if (results.filter((result) => typeof result.chatId === "string").length !== sessions.length) throw new Error("import failed")
})

test.afterAll(async () => {
  await boot?.stop()
})

test("two projects that share a folder name stay apart in a stack: each is named by its parent, and the one chosen as primary is the new chat's checkout", async ({ page }) => {
  if (!boot) throw new Error("boot failed")
  await page.setViewportSize({ width: 1440, height: 900 })
  await page.goto(`${boot.baseUrl}/chat/${firstChatId}`)
  await expect(page.getByRole("textbox", { name: "Chat input" })).toBeVisible()
  const rail = page.locator("[data-sidebar]")
  await rail.getByRole("group", { name: "Sidebar view" }).getByRole("button", { name: "By project" }).click()
  await rail.getByRole("button", { name: "New stack" }).click()

  const panel = rail.locator("form").filter({ has: page.getByRole("textbox", { name: "Stack name" }) })
  await expect(panel.getByRole("button", { name: ALPHA, exact: true })).toHaveCount(1)
  await expect(panel.getByRole("button", { name: BETA, exact: true })).toHaveCount(1)
  await panel.getByRole("textbox", { name: "Stack name" }).fill(STACK)
  await panel.getByRole("button", { name: ALPHA, exact: true }).click()
  await panel.getByRole("button", { name: BETA, exact: true }).click()
  await expect(panel.getByRole("button", { name: BETA, exact: true })).toHaveAttribute("aria-pressed", "true")
  await panel.getByRole("textbox", { name: "Stack name" }).press("Enter")
  await expect(panel).toHaveCount(0)

  await rail.getByRole("button", { name: new RegExp(`^${STACK}`) }).click()
  await rail.getByRole("button", { name: "New chat", exact: true }).click()
  const create = rail.getByRole("button", { name: "Create Chat" })
  await expect(create).toBeVisible()
  await expect(page.getByRole("radio", { name: `Set ${ALPHA} as primary` })).toHaveCount(1)
  await expect(page.getByRole("combobox", { name: `Worktree for ${BETA}` })).toHaveCount(1)
  await page.getByRole("radio", { name: `Set ${BETA} as primary` }).check()
  await create.click()

  await expect(page).toHaveURL(/\/chat\/[^/]+$/)
  await expect(page).not.toHaveURL(new RegExp(firstChatId))
  await page.getByRole("textbox", { name: "Chat input" }).click()
  await page.keyboard.press("ControlOrMeta+b")
  await expect(page.getByRole("region", { name: "Inspector" }).locator("header")).toContainText(BETA)
})

test("editing a stack's members changes them only on Save, Cancel leaves the stack as it was, and cancelling its deletion keeps it", async ({ page }) => {
  if (!boot) throw new Error("boot failed")
  const title = "Edit members stack"
  await page.setViewportSize({ width: 1440, height: 900 })
  await page.goto(`${boot.baseUrl}/chat/${firstChatId}`)
  const rail = page.locator("[data-sidebar]")
  await rail.getByRole("group", { name: "Sidebar view" }).getByRole("button", { name: "By project" }).click()
  await rail.getByRole("button", { name: "New stack" }).click()
  const panel = rail.locator("form").filter({ has: page.getByRole("textbox", { name: "Stack name" }) })
  await panel.getByRole("textbox", { name: "Stack name" }).fill(title)
  await panel.getByRole("button", { name: ALPHA, exact: true }).click()
  await panel.getByRole("button", { name: "rallium", exact: true }).click()
  await panel.getByRole("textbox", { name: "Stack name" }).press("Enter")
  await expect(panel).toHaveCount(0)

  const stackRow = rail.locator(".group\\/section").filter({ has: page.getByRole("button", { name: new RegExp(`^${title}`) }) })
  const openEdit = async () => {
    await stackRow.hover()
    await stackRow.getByRole("button", { name: "Stack actions" }).click()
    await page.getByRole("menu", { name: `Actions for ${title}` }).getByRole("menuitem", { name: "Edit members", exact: true }).click()
    await expect(panel).toHaveCount(1)
  }
  const members = async () => ({
    alpha: await panel.getByRole("button", { name: ALPHA, exact: true }).getAttribute("aria-pressed"),
    beta: await panel.getByRole("button", { name: BETA, exact: true }).getAttribute("aria-pressed"),
    rallium: await panel.getByRole("button", { name: "rallium", exact: true }).getAttribute("aria-pressed"),
  })

  await openEdit()
  expect(await members()).toEqual({ alpha: "true", beta: "false", rallium: "true" })
  await panel.getByRole("button", { name: ALPHA, exact: true }).click()
  await panel.getByRole("button", { name: BETA, exact: true }).click()
  expect(await members()).toEqual({ alpha: "false", beta: "true", rallium: "true" })
  await panel.getByRole("button", { name: "Cancel" }).click()
  await expect(panel).toHaveCount(0)

  await openEdit()
  expect(await members()).toEqual({ alpha: "true", beta: "false", rallium: "true" })
  await panel.getByRole("button", { name: ALPHA, exact: true }).click()
  await panel.getByRole("button", { name: BETA, exact: true }).click()
  await panel.getByRole("button", { name: "Save" }).click()
  await expect(panel).toHaveCount(0)
  await page.reload()
  await openEdit()
  expect(await members()).toEqual({ alpha: "false", beta: "true", rallium: "true" })
  await panel.getByRole("button", { name: "Cancel" }).click()

  await stackRow.hover()
  await stackRow.getByRole("button", { name: "Stack actions" }).click()
  await page.getByRole("menu", { name: `Actions for ${title}` }).getByRole("menuitem", { name: `Delete ${title}` }).click()
  const confirm = rail.getByText(`Delete "${title}"?`).locator("..")
  await expect(confirm).toBeVisible()
  await confirm.getByRole("button", { name: "Cancel" }).click()
  await expect(confirm).toHaveCount(0)
  await page.reload()
  await expect(rail.getByRole("button", { name: new RegExp(`^${title}`) })).toHaveCount(1)
})
