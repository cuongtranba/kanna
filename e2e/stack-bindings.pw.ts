import { test, expect } from "@playwright/test"
import { execFileSync } from "node:child_process"
import { readFileSync } from "node:fs"
import { join } from "node:path"
import { bootKanna, type KannaBoot } from "#e2e/boot.ts"
import { fixtureSessions, seedWorkspace } from "#e2e/workspace-fixture.ts"
import { wsCommand } from "#e2e/ws-command.ts"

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

interface StackLogEntry {
  type: string
  stackId: string
  title?: string
}

function stackEvents(home: string, stackId?: string): StackLogEntry[] {
  return readFileSync(join(home, ".kanna", "data", "stacks.jsonl"), "utf8")
    .split("\n")
    .filter((line: string) => line.trim() !== "")
    .map((line: string): StackLogEntry => JSON.parse(line))
    .filter((event: StackLogEntry) => stackId === undefined || event.stackId === stackId)
}

test("a save whose added member was hidden meanwhile changes nothing, keeps the draft and says why, and the retry after reopening it swaps the member once", async ({ page }) => {
  if (!boot) throw new Error("boot failed")
  const title = "Failing edit stack"
  const betaPath = join(boot.kannaHome, "work/beta/kanna-app")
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
  await stackRow.hover()
  await stackRow.getByRole("button", { name: "Stack actions" }).click()
  await page.getByRole("menu", { name: `Actions for ${title}` }).getByRole("menuitem", { name: "Edit members", exact: true }).click()
  await panel.getByRole("button", { name: ALPHA, exact: true }).click()
  await panel.getByRole("button", { name: BETA, exact: true }).click()

  const other = await page.context().newPage()
  await other.goto(`${boot.baseUrl}/chat/${firstChatId}`)
  const betaId = JSON.parse(await wsCommand(other, "beta-id", { type: "project.open", localPath: betaPath })).result.projectId
  const hidden = JSON.parse(await wsCommand(other, "hide-beta", { type: "project.remove", projectId: betaId }))
  expect(hidden.type).toBe("ack")

  const unavailableBeta = panel.getByRole("button", { name: `${BETA} (unavailable)`, exact: true })
  await expect(unavailableBeta).toHaveAttribute("aria-pressed", "true")
  await panel.getByRole("button", { name: "Save" }).click()
  await expect(panel.getByRole("alert")).toContainText("was hidden after this form opened")
  await expect(panel).toHaveCount(1)
  await expect(unavailableBeta).toHaveAttribute("aria-pressed", "true")

  const stackId = stackEvents(boot.kannaHome).find((event) => event.type === "stack_added" && event.title === title)?.stackId ?? ""
  expect(stackEvents(boot.kannaHome, stackId).map((event) => event.type)).toEqual(["stack_added"])

  JSON.parse(await wsCommand(other, "reopen-beta", { type: "project.open", localPath: betaPath }))
  await other.close()
  await expect(panel.getByRole("button", { name: BETA, exact: true })).toHaveAttribute("aria-pressed", "true")
  await panel.getByRole("button", { name: "Save" }).click()
  await expect(panel).toHaveCount(0)

  expect(stackEvents(boot.kannaHome, stackId).map((event) => event.type)).toEqual(["stack_added", "stack_project_added", "stack_project_removed"])
  await page.reload()
  await stackRow.hover()
  await stackRow.getByRole("button", { name: "Stack actions" }).click()
  await page.getByRole("menu", { name: `Actions for ${title}` }).getByRole("menuitem", { name: "Edit members", exact: true }).click()
  await expect(panel.getByRole("button", { name: ALPHA, exact: true })).toHaveAttribute("aria-pressed", "false")
  await expect(panel.getByRole("button", { name: BETA, exact: true })).toHaveAttribute("aria-pressed", "true")
  await expect(panel.getByRole("button", { name: "rallium", exact: true })).toHaveAttribute("aria-pressed", "true")
})


test("two clients editing one stack: an older form that only changes members keeps the other client's rename and instructions, and a rename that conflicts saves nothing and keeps the draft", async ({ page }) => {
  if (!boot) throw new Error("boot failed")
  const home = boot.kannaHome
  const title = "Two client stack"
  await page.setViewportSize({ width: 1440, height: 900 })
  await page.goto(`${boot.baseUrl}/chat/${firstChatId}`)
  const other = await page.context().newPage()
  await other.goto(`${boot.baseUrl}/chat/${firstChatId}`)
  const projectId = async (path: string) => JSON.parse(await wsCommand(other, `open-${path}`, { type: "project.open", localPath: join(home, path) })).result.projectId
  const created = JSON.parse(await wsCommand(other, "create", { type: "stack.create", title, projectIds: [await projectId("work/alpha/kanna-app"), await projectId("work/rallium")] }))
  expect(created.type).toBe("ack")
  const stackId = stackEvents(home).find((event) => event.type === "stack_added" && event.title === title)?.stackId ?? ""

  const rail = page.locator("[data-sidebar]")
  await rail.getByRole("group", { name: "Sidebar view" }).getByRole("button", { name: "By project" }).click()
  const panel = rail.locator("form").filter({ has: page.getByRole("textbox", { name: "Stack name" }) })
  const openEdit = async (name: string) => {
    const row = rail.locator(".group\\/section").filter({ has: page.getByRole("button", { name: new RegExp(`^${name}`) }) })
    await row.hover()
    await row.getByRole("button", { name: "Stack actions" }).click()
    await page.getByRole("menu", { name: `Actions for ${name}` }).getByRole("menuitem", { name: "Edit members", exact: true }).click()
  }

  await openEdit(title)
  await panel.getByRole("button", { name: BETA, exact: true }).click()
  expect(JSON.parse(await wsCommand(other, "rename", { type: "stack.rename", stackId, title: "Renamed elsewhere" })).type).toBe("ack")
  expect(JSON.parse(await wsCommand(other, "instructions", { type: "stack.setInstructions", stackId, instructions: "api before web" })).type).toBe("ack")
  await expect(panel.getByRole("textbox", { name: "Stack name" })).toHaveValue(title)
  await panel.getByRole("button", { name: "Save" }).click()
  await expect(panel).toHaveCount(0)
  expect(stackEvents(home, stackId).map((event) => event.type)).toEqual(["stack_added", "stack_renamed", "stack_instructions_set", "stack_project_added"])

  await openEdit("Renamed elsewhere")
  await expect(panel.getByRole("textbox", { name: "Stack instructions" })).toHaveValue("api before web")
  expect(JSON.parse(await wsCommand(other, "rename-again", { type: "stack.rename", stackId, title: "Theirs" })).type).toBe("ack")
  await panel.getByRole("textbox", { name: "Stack name" }).fill("Mine")
  await panel.getByRole("button", { name: "rallium", exact: true }).click()
  for (let attempt = 0; attempt < 2; attempt += 1) {
    await panel.getByRole("button", { name: "Save" }).click()
    await expect(panel.getByRole("alert")).toHaveText("This stack was renamed to “Theirs” after this form opened. Nothing was saved and your changes are still in the form. Cancel and edit the stack again to start from the latest version.")
  }
  await expect(panel.getByRole("textbox", { name: "Stack name" })).toHaveValue("Mine")
  await expect(panel.getByRole("button", { name: "rallium", exact: true })).toHaveAttribute("aria-pressed", "false")
  expect(stackEvents(home, stackId).map((event) => event.type)).toEqual(["stack_added", "stack_renamed", "stack_instructions_set", "stack_project_added", "stack_renamed"])
  await other.close()

  await panel.getByRole("button", { name: "Cancel" }).click()
  await page.reload()
  await openEdit("Theirs")
  await expect(panel.getByRole("textbox", { name: "Stack instructions" })).toHaveValue("api before web")
  await expect(panel.getByRole("button", { name: "rallium", exact: true })).toHaveAttribute("aria-pressed", "true")
  await expect(panel.getByRole("button", { name: BETA, exact: true })).toHaveAttribute("aria-pressed", "true")
  await panel.getByRole("button", { name: "Cancel" }).click()
})
