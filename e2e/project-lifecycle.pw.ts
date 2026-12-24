import { test, expect, type Page } from "@playwright/test"
import { readFile, rename, rm, symlink, writeFile } from "node:fs/promises"
import { join } from "node:path"
import { bootKanna, type AgentMode, type KannaBoot } from "#e2e/boot.ts"
import { fixtureAgentPrompts } from "#e2e/fixture-agent/index.ts"
import { fixtureSessions, seedWorkspace } from "#e2e/workspace-fixture.ts"
import { wsCommand } from "#e2e/ws-command.ts"

async function bootImported(agent: AgentMode = "disabled"): Promise<{ boot: KannaBoot; chatIds: string[] }> {
  const boot = await bootKanna({ seed: async (home) => { await seedWorkspace(home, 0) }, agent })
  const sessions = fixtureSessions(0)
  const { chromium } = await import("@playwright/test")
  const browser = await chromium.launch()
  try {
    const page = await browser.newPage()
    await page.goto(boot.baseUrl)
    await page.waitForSelector("[data-sidebar]", { state: "attached" })
    const imported = JSON.parse(await wsCommand(page, "import", { type: "sessions.importClaudeSession", sessionIds: sessions.map((session) => session.id) }))
    const chatIds: string[] = (imported.result?.results ?? []).flatMap((result: { chatId?: string }) => (typeof result.chatId === "string" ? [result.chatId] : []))
    if (chatIds.length !== sessions.length) throw new Error("import failed")
    return { boot, chatIds }
  } finally {
    await browser.close()
  }
}

async function projectHeaders(page: Page): Promise<string[]> {
  return page.locator("[data-sidebar]").getByRole("button", { name: "Drag to reorder project" }).evaluateAll((handles) =>
    handles.map((handle) => handle.nextElementSibling?.textContent?.trim() ?? ""),
  )
}

function railRows(page: Page) {
  return page.locator('[data-sidebar] section[aria-label$="sessions"] [data-chat-id]')
}

test("projects put in a chosen order keep that order after the server restarts, and two checkouts with one folder name are told apart", async ({ page }) => {
  let { boot, chatIds } = await bootImported()
  try {
    await page.setViewportSize({ width: 1440, height: 900 })
    await page.goto(`${boot.baseUrl}/chat/${chatIds[0]}`)
    await page.locator("[data-sidebar]").getByRole("button", { name: "By project" }).click()
    const before = await projectHeaders(page)
    expect(before).toHaveLength(3)
    expect(new Set(before).size).toBe(3)
    expect(before).toEqual(expect.arrayContaining(["kanna-app · alpha", "kanna-app · beta", "rallium"]))

    const moved = [...before].reverse()
    await page.goto(`${boot.baseUrl}/projects`)
    const idOf = async (label: string) => {
      const [name, parent] = label.split(" · ")
      const path = parent ? `~/work/${parent}/${name}` : `~/work/${name}`
      const attr = await page.locator('[data-directory-result^="project:"]').filter({ hasText: path }).getAttribute("data-directory-result")
      return attr?.replace("project:", "") ?? ""
    }
    const projectIds = await Promise.all(moved.map(idOf))
    expect(JSON.parse(await wsCommand(page, "reorder", { type: "sidebar.reorderProjectGroups", projectIds })).type).not.toBe("error")
    await page.goto(`${boot.baseUrl}/chat/${chatIds[0]}`)
    await expect.poll(() => projectHeaders(page)).toEqual(moved)

    boot = await boot.restart()
    await page.goto(`${boot.baseUrl}/chat/${chatIds[0]}`)
    await expect(page.locator("[data-sidebar]").getByRole("button", { name: "By project" })).toHaveAttribute("aria-pressed", "true")
    await expect.poll(() => projectHeaders(page)).toEqual(moved)
  } finally {
    await boot.stop()
  }
})

test("a project whose folder was deleted is marked Folder missing in the directory and on its page, which refuses to start a session there and keeps the text, while its sessions stay listed", async ({ page }) => {
  let { boot, chatIds } = await bootImported()
  try {
    await rm(join(boot.kannaHome, "work/rallium"), { recursive: true, force: true })
    boot = await boot.restart()
    await page.setViewportSize({ width: 1440, height: 900 })
    await page.goto(`${boot.baseUrl}/chat/${chatIds[0]}`)
    await page.locator("[data-sidebar]").getByRole("link", { name: "Projects" }).or(page.locator("[data-sidebar]").getByRole("button", { name: "Projects", exact: true })).first().click()
    const rallium = page.locator('[data-directory-result^="project:"]').filter({ hasText: "~/work/rallium" })
    await expect(rallium).toContainText("Folder missing")
    await expect(page.locator('[data-directory-result^="project:"]').filter({ hasText: "Folder missing" })).toHaveCount(1)

    await rallium.click()
    await expect(page.getByRole("heading", { level: 1, name: "rallium" })).toBeVisible()
    const composer = page.getByRole("region", { name: "Start a session" })
    await expect(composer.getByRole("status")).toHaveText("~/work/rallium is missing or is not a folder. Your text is kept. Restore the folder and try again.")
    const draft = composer.getByRole("textbox", { name: "What should the session do?" })
    await draft.fill("Untangle the flaky contact test")
    await composer.getByRole("button", { name: "Start and send", exact: true }).click()
    await expect(composer.getByRole("button", { name: "Start and send", exact: true })).toBeEnabled()
    await expect(composer.getByRole("status")).toHaveText("~/work/rallium is missing or is not a folder. Your text is kept. Restore the folder and try again.")
    await expect(composer.getByRole("alert")).toHaveCount(0)
    await expect(draft).toHaveValue("Untangle the flaky contact test")
    await expect(page).toHaveURL(/\/projects\//)
    await expect(page.getByRole("heading", { name: "Recent sessions" })).toBeVisible()
    await expect(page.getByText("Fix flaky assembly contact test")).toHaveCount(2)
  } finally {
    await boot.stop()
  }
})

async function lastCreatedChatProjectId(home: string): Promise<string | undefined> {
  const log = await readFile(join(home, ".kanna", "data", "chats.jsonl"), "utf8")
  const created = log.split("\n").filter((line: string) => line.includes('"type":"chat_created"'))
  return JSON.parse(created.at(-1) ?? "{}").projectId
}

async function createdChatCount(home: string): Promise<number> {
  const log = await readFile(join(home, ".kanna", "data", "chats.jsonl"), "utf8").catch(() => "")
  return log.split("\n").filter((line: string) => line.includes('"type":"chat_created"')).length
}

test("on Home, a chosen project whose folder is replaced by a file keeps the draft and the target through star, hide and reopen, shows one recovery notice, creates and sends nothing anywhere, and starts there once the folder is back", async ({ page }) => {
  test.fail(true, "known bug: the project stays marked (folder missing) after its folder is back")
  let { boot } = await bootImported("fixture")
  try {
    await page.setViewportSize({ width: 1440, height: 900 })
    await page.goto(`${boot.baseUrl}/projects`)
    const alphaRow = page.locator('[data-directory-result^="project:"]').filter({ hasText: "~/work/alpha/kanna-app" })
    const alphaId = (await alphaRow.getAttribute("data-directory-result"))?.replace("project:", "") ?? ""
    expect(alphaId).not.toBe("")
    await page.getByRole("navigation", { name: "Workspace" }).getByRole("button", { name: "Home" }).click()
    const picker = page.getByRole("combobox", { name: "Project for the new session" })
    await picker.selectOption(alphaId)
    const draft = page.getByRole("textbox", { name: "What should the session do?" })
    await draft.fill("Plan the release notes")
    const promptsBefore = (await fixtureAgentPrompts(boot.kannaHome)).length
    const chatsBefore = await createdChatCount(boot.kannaHome)

    const alphaDir = join(boot.kannaHome, "work/alpha/kanna-app")
    const parkedDir = join(boot.kannaHome, "work/alpha/kanna-app-parked")
    await rename(alphaDir, parkedDir)
    await writeFile(alphaDir, "not a folder\n")
    const composer = page.getByRole("region", { name: "Start a session" })
    await composer.getByRole("button", { name: "Start and send", exact: true }).click()
    const missingNotice = composer.getByRole("status")
    await expect(missingNotice).toHaveText("~/work/alpha/kanna-app is missing or is not a folder. Your text is kept. Restore the folder and try again, or choose another project.")
    await expect(composer.getByRole("button", { name: "Start and send", exact: true })).toBeEnabled()
    await expect(composer.getByRole("alert")).toHaveCount(0)
    expect(await createdChatCount(boot.kannaHome)).toBe(chatsBefore)
    await expect(picker).toHaveValue(alphaId)
    await expect(picker.locator("option:checked")).toHaveText("kanna-app · alpha (folder missing)")
    await expect(picker.locator("option", { hasText: "kanna-app · beta" })).toHaveText("kanna-app · beta")
    await expect(draft).toHaveValue("Plan the release notes")
    await expect(page).toHaveURL(`${boot.baseUrl}/`)

    expect(JSON.parse(await wsCommand(page, "star", { type: "project.setStar", projectId: alphaId, starred: true })).type).not.toBe("error")
    await expect(picker).toHaveValue(alphaId)
    await expect(draft).toHaveValue("Plan the release notes")

    expect(JSON.parse(await wsCommand(page, "hide", { type: "project.remove", projectId: alphaId })).type).not.toBe("error")
    await expect(page.getByRole("status").filter({ hasText: "This project is hidden or no longer saved. Your text is kept. Reopen its folder from Projects, or choose another project." })).toBeVisible()
    await expect(picker).toHaveValue(alphaId)
    await expect(page.getByRole("region", { name: "Start a session" }).getByRole("button", { name: "Start and send", exact: true })).toBeDisabled()
    await expect(draft).toHaveValue("Plan the release notes")

    await rm(alphaDir)
    await rename(parkedDir, alphaDir)
    const reopened = JSON.parse(await wsCommand(page, "reopen", { type: "project.open", localPath: alphaDir }))
    expect(reopened.result?.projectId).toBe(alphaId)
    await expect(picker.locator("option:checked")).toHaveText(/^kanna-app · alpha/)
    await expect(draft).toHaveValue("Plan the release notes")
    expect((await fixtureAgentPrompts(boot.kannaHome)).length).toBe(promptsBefore)
    expect(await createdChatCount(boot.kannaHome)).toBe(chatsBefore)
    await expect(missingNotice).toHaveCount(0)

    await composer.getByRole("button", { name: "Start and send", exact: true }).click()
    await composer.getByRole("button", { name: "Open session" }).click()
    await expect(page).toHaveURL(/\/chat\//)
    await expect(page.getByText("Fixture agent reply: Plan the release notes")).toBeVisible()
    expect((await fixtureAgentPrompts(boot.kannaHome)).slice(promptsBefore).filter((prompt) => prompt === "Plan the release notes")).toHaveLength(1)
    expect(await createdChatCount(boot.kannaHome)).toBe(chatsBefore + 1)
    expect(await lastCreatedChatProjectId(boot.kannaHome)).toBe(alphaId)
  } finally {
    await boot.stop()
  }
})

test("opening a saved folder again through a symlinked path returns the same project and the directory still lists it once, apart from the same-named checkout", async ({ page }) => {
  const { boot } = await bootImported()
  try {
    await page.setViewportSize({ width: 1440, height: 900 })
    await page.goto(`${boot.baseUrl}/projects`)
    const rows = page.locator('[data-directory-result^="project:"]')
    const alphaRow = rows.filter({ hasText: "~/work/alpha/kanna-app" })
    const alphaId = (await alphaRow.getAttribute("data-directory-result"))?.replace("project:", "") ?? ""
    const rowCount = await rows.count()
    const alias = join(boot.kannaHome, "alpha-alias")
    await symlink(join(boot.kannaHome, "work/alpha/kanna-app"), alias)
    const opened = JSON.parse(await wsCommand(page, "alias", { type: "project.open", localPath: alias }))
    expect(opened.result?.projectId).toBe(alphaId)
    await page.reload()
    await expect(rows.filter({ hasText: "~/work/beta/kanna-app" })).toHaveCount(1)
    await expect(alphaRow).toHaveCount(1)
    await expect(rows).toHaveCount(rowCount)
    await expect(rows.filter({ hasText: "alpha-alias" })).toHaveCount(0)
  } finally {
    await boot.stop()
  }
})

test("importing a live Claude session again keeps it followed, and a session taken over by sending a message stays unfollowed when imported again", async ({ page }) => {
  const { boot, chatIds } = await bootImported("fixture")
  const sessions = fixtureSessions(0)
  try {
    await page.setViewportSize({ width: 1440, height: 900 })
    const following = page.getByText("following", { exact: true }).filter({ visible: true })
    const importAgain = async (indexes: number[]) => {
      const envelope = JSON.parse(await wsCommand(page, `again-${indexes.join("-")}`, { type: "sessions.importClaudeSession", sessionIds: indexes.map((index) => sessions[index]?.id ?? "") }))
      return (envelope.result?.results ?? []).map((row: { chatId?: string }) => row.chatId)
    }

    await page.goto(`${boot.baseUrl}/chat/${chatIds[0]}`)
    await expect(following).toHaveCount(1)
    expect(await importAgain([0, 1])).toEqual([chatIds[0], chatIds[1]])
    await expect(following).toHaveCount(1)
    await page.reload()
    await expect(following).toHaveCount(1)
    await expect(railRows(page)).toHaveCount(chatIds.length)

    await page.goto(`${boot.baseUrl}/chat/${chatIds[1]}`)
    await expect(following).toHaveCount(1)
    await page.getByRole("textbox", { name: "Chat input" }).click()
    await page.keyboard.type("Take over this session")
    await page.keyboard.press("Enter")
    await expect(page.getByText("Fixture agent reply: Take over this session")).toBeVisible()
    await expect(following).toHaveCount(0)
    expect(await importAgain([1])).toEqual([chatIds[1]])
    await page.reload()
    await expect(page.getByText("Fixture agent reply: Take over this session")).toBeVisible()
    await expect(following).toHaveCount(0)
    await page.goto(`${boot.baseUrl}/chat/${chatIds[0]}`)
    await expect(following).toHaveCount(1)
    await expect(railRows(page)).toHaveCount(chatIds.length)
  } finally {
    await boot.stop()
  }
})

test("importing the same Claude sessions again, all at once or by id, adds no second copy and opens the session already imported", async ({ page }) => {
  const boot = await bootKanna({ seed: async (home) => { await seedWorkspace(home, 0) } })
  const sessions = fixtureSessions(0)
  try {
    await page.setViewportSize({ width: 1440, height: 900 })
    await page.goto(`${boot.baseUrl}/projects`)
    const importAll = async () => {
      await page.getByRole("button", { name: "Import Claude sessions" }).first().click()
      await page.getByRole("dialog").getByRole("button", { name: "Import all" }).click()
      const done = page.getByRole("alertdialog").or(page.getByRole("dialog").filter({ hasText: "Import complete" }))
      await expect(done).toContainText("Import complete")
      const text = (await done.textContent()) ?? ""
      await done.getByRole("button").first().click()
      await expect(done).toHaveCount(0)
      return text
    }
    expect(await importAll()).toContain(`Imported ${sessions.length}`)
    await expect(railRows(page)).toHaveCount(sessions.length)

    const again = await importAll()
    expect(again).toContain("Imported 0")
    await expect(railRows(page)).toHaveCount(sessions.length)

    const first = sessions[0]
    if (!first) throw new Error("no fixture session")
    await page.getByRole("button", { name: "Import Claude sessions" }).first().click()
    await page.getByRole("dialog").getByPlaceholder(/Paste one or more session ids/).fill(first.id)
    await page.getByRole("dialog").getByRole("button", { name: "Import session" }).click()
    const row = railRows(page).filter({ hasText: first.title })
    await expect(row).toHaveCount(1)
    const chatId = await row.getAttribute("data-chat-id")
    await expect(page).toHaveURL(new RegExp(`/chat/${chatId}$`))
    await expect(railRows(page)).toHaveCount(sessions.length)
  } finally {
    await boot.stop()
  }
})
