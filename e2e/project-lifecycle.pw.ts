import { test, expect, type Page } from "@playwright/test"
import { rm } from "node:fs/promises"
import { join } from "node:path"
import { bootKanna, type KannaBoot } from "./boot"
import { fixtureSessions, seedWorkspace } from "./workspace-fixture"
import { wsCommand } from "./ws-command"

async function bootImported(): Promise<{ boot: KannaBoot; chatIds: string[] }> {
  const boot = await bootKanna({ seed: async (home) => { await seedWorkspace(home, 0) } })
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

test("a project whose folder was deleted is marked Folder missing in the directory and on its page, which starts no session there, while its sessions stay listed", async ({ page }) => {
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
    await expect(page.getByRole("status").filter({ hasText: "~/work/rallium no longer exists" })).toBeVisible()
    await expect(page.getByPlaceholder(/What should the session in rallium do/)).toHaveCount(0)
    await expect(page.getByRole("heading", { name: "Recent sessions" })).toBeVisible()
    await expect(page.getByText("Fix flaky assembly contact test")).toHaveCount(2)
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
