import { readdir, readFile } from "node:fs/promises"
import { join } from "node:path"
import { test, expect, type Page } from "@playwright/test"
import { bootKanna, type KannaBoot } from "./boot"
import { seedWorkspace } from "./workspace-fixture"

const SYNTHETIC_KEY = "fixture-endpoint-key-not-real-0000"

let boot: KannaBoot | undefined

test.beforeAll(async () => {
  boot = await bootKanna({ seed: async (home) => { await seedWorkspace(home, 0) } })
})

test.afterAll(async () => {
  await boot?.stop()
})

function started(): KannaBoot {
  if (!boot) throw new Error("boot failed")
  return boot
}

async function filesHolding(dir: string, needle: string): Promise<string[]> {
  const found: string[] = []
  for (const entry of await readdir(dir, { withFileTypes: true, recursive: true })) {
    if (!entry.isFile()) continue
    const path = join(entry.parentPath, entry.name)
    if ((await readFile(path)).includes(needle)) found.push(path)
  }
  return found
}

async function openSection(page: Page, id: string) {
  await page.goto(`${started().baseUrl}/settings/${id}`)
  await expect(page.locator("[aria-current=page]").first()).toBeVisible()
}

test("cancelling an edited snippet keeps the saved expansion, before and after a reload", async ({ page }) => {
  await openSection(page, "snippets")
  await page.getByRole("button", { name: "Add snippet" }).first().click()
  await page.getByPlaceholder("pgm").fill("fxsnip")
  await page.getByPlaceholder("pull request green then merge").fill("saved expansion")
  await page.getByRole("button", { name: "Add snippet" }).last().click()
  await expect(page.getByText("saved expansion")).toBeVisible()
  await page.getByRole("button", { name: "Edit fxsnip" }).click()
  await expect(page.getByRole("heading", { name: "Edit snippet" })).toBeVisible()
  await page.getByPlaceholder("pull request green then merge").fill("unsaved change")
  await page.getByRole("button", { name: "Cancel" }).click()
  await expect(page.getByText("saved expansion")).toBeVisible()
  await expect(page.getByText("unsaved change")).toHaveCount(0)
  await page.reload()
  await expect(page.getByText("saved expansion")).toBeVisible()
  await expect(page.getByText("unsaved change")).toHaveCount(0)
})

test("a provider endpoint typed with a synthetic key and cancelled is never stored, and the key field stays masked", async ({ page }) => {
  await openSection(page, "providers")
  await page.getByRole("button", { name: "Add endpoint" }).first().click()
  await page.getByText("Custom…").click()
  await page.getByPlaceholder("GLM (Z.AI)").fill("Fixture endpoint")
  await page.getByPlaceholder("https://api.example.com/anthropic").fill("http://127.0.0.1:9/anthropic")
  const key = page.getByLabel("API key", { exact: true })
  await key.fill(SYNTHETIC_KEY)
  await expect(key).toHaveAttribute("type", "password")
  await page.getByRole("button", { name: "Cancel" }).click()
  await expect(page.getByText("Fixture endpoint")).toHaveCount(0)
  await page.reload()
  await expect(page.getByText("Fixture endpoint")).toHaveCount(0)
  expect(await filesHolding(started().kannaHome, SYNTHETIC_KEY)).toEqual([])
})

test("a cancelled MCP server draft adds no server, before and after a reload", async ({ page }) => {
  await openSection(page, "mcp-servers")
  await page.getByRole("button", { name: "Add server" }).first().click()
  await expect(page.getByRole("heading", { name: "Add MCP server" })).toBeVisible()
  await page.getByPlaceholder("fs").fill("fixture-cancelled")
  await page.getByPlaceholder("/usr/local/bin/mcp-filesystem").fill("/bin/true")
  await page.getByRole("button", { name: "Cancel" }).click()
  await expect(page.getByRole("heading", { name: "Add MCP server" })).toHaveCount(0)
  await expect(page.getByText("fixture-cancelled")).toHaveCount(0)
  await page.reload()
  await expect(page.getByText("fixture-cancelled")).toHaveCount(0)
  expect(await filesHolding(started().kannaHome, "fixture-cancelled")).toEqual([])
})

test("an MCP server whose command exits at once shows Failed with its reason, reachable by keyboard, and can be tested again", async ({ page }) => {
  await openSection(page, "mcp-servers")
  await page.getByRole("button", { name: "Add server" }).first().click()
  await page.getByPlaceholder("fs").fill("fixture-failing")
  await page.getByPlaceholder("/usr/local/bin/mcp-filesystem").fill("/usr/bin/false")
  await page.getByRole("button", { name: "Add server" }).last().click()
  const row = page.getByRole("listitem").filter({ hasText: "fixture-failing" })
  await expect(row).toBeVisible()
  const test = row.getByRole("button", { name: "Test connection" })
  await test.click()
  const failed = row.getByText("Failed", { exact: true })
  await expect(failed).toBeVisible({ timeout: 30_000 })
  await failed.focus()
  await expect(failed).toBeFocused()
  await expect(page.getByRole("tooltip")).toContainText(/\S/)
  await expect(test).toBeEnabled()
})
