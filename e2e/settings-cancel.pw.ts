import { createHash } from "node:crypto"
import { readdir, readFile } from "node:fs/promises"
import { join } from "node:path"
import { test, expect, type Page } from "@playwright/test"
import { bootKanna, type KannaBoot } from "#e2e/boot.ts"
import { seedWorkspace } from "#e2e/workspace-fixture.ts"
import { KEYBINDING_ACTIONS, KEYBINDING_DEFINITIONS } from "#shared/app-settings-types.ts"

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
  await row.getByRole("checkbox", { name: "Enabled" }).press("Shift+Tab")
  await expect(failed).toBeFocused()
  await expect(page.getByRole("tooltip")).toContainText(/\S/)
  await expect(test).toBeEnabled()
})

async function storedDigests(): Promise<Map<string, string>> {
  const home = started().kannaHome
  const digests = new Map<string, string>()
  for (const entry of await readdir(home, { withFileTypes: true, recursive: true })) {
    if (!entry.isFile() || entry.name.endsWith(".log")) continue
    const path = join(entry.parentPath, entry.name)
    if (path.includes(join("Library", "Caches"))) continue
    digests.set(path, createHash("sha256").update(await readFile(path)).digest("hex"))
  }
  return digests
}

async function storedScrollback(): Promise<number | null> {
  const text = await readFile(join(started().kannaHome, ".kanna", "data", "settings.json"), "utf8").catch(() => "{}")
  const match = /"scrollbackLines"\s*:\s*(\d+)/.exec(text)
  return match ? Number(match[1]) : null
}

test("Pair a machine on a server started without a password says why it cannot pair, as an alert, and pairs and stores nothing", async ({ page }) => {
  await openSection(page, "beacons")
  await expect(page.getByRole("button", { name: "Pair a machine" })).toBeVisible()
  const before = await storedDigests()
  await page.getByRole("button", { name: "Pair a machine" }).click()
  await expect(page.getByRole("alert")).toHaveText("Pairing a beacon requires a server password. Start Kanna with --password.")
  await expect(page.getByText("No machines paired yet.", { exact: false })).toBeVisible()
  await page.reload()
  await expect(page.getByText("No machines paired yet.", { exact: false })).toBeVisible()
  expect(await storedDigests()).toEqual(before)
})

test("a cancelled MCP source draft adds no source and writes nothing, and Add source stays disabled until an MCP server is chosen", async ({ page }) => {
  await openSection(page, "mcp-sources")
  await expect(page.getByRole("button", { name: "Add source" })).toBeVisible()
  const before = await storedDigests()
  await page.getByRole("button", { name: "Add source" }).click()
  await expect(page.getByRole("heading", { name: "Add MCP source" })).toBeVisible()
  await page.getByRole("textbox", { name: "Name", exact: true }).fill("fixture-source")
  await page.getByRole("textbox", { name: "Resource URIs" }).fill("fixture://inbox")
  await expect(page.getByRole("button", { name: "Add source" })).toBeDisabled()
  await page.getByRole("button", { name: "Cancel" }).click()
  await expect(page.getByText("No MCP sources yet.", { exact: false })).toBeVisible()
  await page.reload()
  await expect(page.getByText("No MCP sources yet.", { exact: false })).toBeVisible()
  expect(await storedDigests()).toEqual(before)
})

test("General has no Cancel: a number field is saved when it loses focus, an out-of-range value is clamped to its bound, and a reload keeps it", async ({ page }) => {
  await openSection(page, "general")
  const scrollback = page.getByRole("spinbutton").first()
  await expect(scrollback).toHaveValue("1000")
  await scrollback.fill("99999")
  await scrollback.blur()
  await expect(scrollback).toHaveValue("5000")
  await expect.poll(storedScrollback).toBe(5000)
  await page.reload()
  await expect(page.getByRole("spinbutton").first()).toHaveValue("5000")
  await page.getByRole("spinbutton").first().fill("1000")
  await page.getByRole("spinbutton").first().blur()
  await expect.poll(storedScrollback).toBe(1000)
})

function terminalToggleField(page: Page) {
  return page.getByRole("textbox", { name: KEYBINDING_DEFINITIONS.toggleEmbeddedTerminal.label, exact: true })
}

test("Keybindings has no Cancel: an edited shortcut is written to keybindings.json when the field loses focus and a reload keeps it", async ({ page }) => {
  const keybindings = join(started().kannaHome, ".kanna", "keybindings.json")
  await openSection(page, "keybindings")
  const field = terminalToggleField(page)
  await expect(field).toHaveValue("cmd+j, ctrl+`")
  await field.fill("cmd+shift+j")
  await field.blur()
  await expect.poll(async () => JSON.parse(await readFile(keybindings, "utf8")).toggleEmbeddedTerminal).toEqual(["cmd+shift+j"])
  await page.reload()
  await expect(terminalToggleField(page)).toHaveValue("cmd+shift+j")
  await terminalToggleField(page).fill("cmd+j, ctrl+`")
  await terminalToggleField(page).blur()
  await expect.poll(async () => JSON.parse(await readFile(keybindings, "utf8")).toggleEmbeddedTerminal).toEqual(["cmd+j", "ctrl+`"])
})

test("a shortcut that cannot be pressed is refused with a message naming it and writes nothing, so the saved shortcuts stay as they were after a reload", async ({ page }) => {
  const keybindings = join(started().kannaHome, ".kanna", "keybindings.json")
  await openSection(page, "keybindings")
  const field = terminalToggleField(page)
  await field.fill("cmd+shift+j")
  await field.blur()
  await expect.poll(async () => JSON.parse(await readFile(keybindings, "utf8")).toggleEmbeddedTerminal).toEqual(["cmd+shift+j"])
  const saved = await readFile(keybindings, "utf8")
  for (const typed of ["cmd+shift+j, not a shortcut!!", "cmd+@@", "ctrl+a+b", "cmd+alt"]) {
    await field.fill(typed)
    await field.blur()
    await expect(page.getByRole("alert")).toContainText(typed.split(", ").at(-1) ?? typed)
    expect(await readFile(keybindings, "utf8")).toBe(saved)
  }
  await page.reload()
  await expect(terminalToggleField(page)).toHaveValue("cmd+shift+j")
  await expect(page.getByRole("alert")).toHaveCount(0)
  await terminalToggleField(page).fill("cmd+j, ctrl+`")
  await terminalToggleField(page).blur()
  await expect.poll(async () => JSON.parse(await readFile(keybindings, "utf8")).toggleEmbeddedTerminal).toEqual(["cmd+j", "ctrl+`"])
  await expect(page.getByRole("alert")).toHaveCount(0)
})

test("every shortcut field is named by its row title, keeps a 44px target on a phone, and saves and restores from the keyboard", async ({ page }) => {
  const keybindings = join(started().kannaHome, ".kanna", "keybindings.json")
  await openSection(page, "keybindings")
  await page.setViewportSize({ width: 390, height: 844 })
  for (const label of KEYBINDING_ACTIONS.map((action) => KEYBINDING_DEFINITIONS[action].label)) {
    const field = page.getByRole("textbox", { name: label, exact: true })
    await expect(field).toHaveCount(1)
    expect((await field.boundingBox())?.height ?? 0).toBeGreaterThanOrEqual(44)
  }
  const field = page.getByRole("textbox", { name: "Open add project", exact: true })
  await field.focus()
  await page.keyboard.press("ControlOrMeta+a")
  await page.keyboard.type("cmd+alt+p")
  await page.keyboard.press("Enter")
  await expect.poll(async () => JSON.parse(await readFile(keybindings, "utf8")).openAddProject).toEqual(["cmd+alt+p"])
  await expect(field).not.toHaveAttribute("aria-busy", "true")
  await page.keyboard.press("Shift+Tab")
  const restore = page.getByRole("button", { name: "Restore: cmd+alt+o" })
  await expect(restore).toBeFocused()
  await expect(restore).toBeEnabled()
  await page.keyboard.press("Enter")
  await expect.poll(async () => JSON.parse(await readFile(keybindings, "utf8")).openAddProject).toEqual(["cmd+alt+o"])
  await expect(field).toHaveValue("cmd+alt+o")
})

test("editing one shortcut and moving straight to another saves both, without the first save wiping the second draft", async ({ page }) => {
  const keybindings = join(started().kannaHome, ".kanna", "keybindings.json")
  await openSection(page, "keybindings")
  const sidebar = page.getByRole("textbox", { name: "Toggle right sidebar", exact: true })
  const finder = page.getByRole("textbox", { name: "Open in Finder", exact: true })
  const sidebarBefore = await sidebar.inputValue()
  const finderBefore = await finder.inputValue()
  await sidebar.fill("ctrl+shift+y")
  await finder.fill("cmd+shift+u")
  await finder.blur()
  await expect.poll(async () => {
    const saved = JSON.parse(await readFile(keybindings, "utf8"))
    return [saved.toggleRightSidebar, saved.openInFinder]
  }).toEqual([["ctrl+shift+y"], ["cmd+shift+u"]])
  await expect(sidebar).toHaveValue("ctrl+shift+y")
  await expect(finder).toHaveValue("cmd+shift+u")
  await page.reload()
  await expect(page.getByRole("textbox", { name: "Toggle right sidebar", exact: true })).toHaveValue("ctrl+shift+y")
  await expect(page.getByRole("textbox", { name: "Open in Finder", exact: true })).toHaveValue("cmd+shift+u")
  await page.getByRole("textbox", { name: "Toggle right sidebar", exact: true }).fill(sidebarBefore)
  await page.getByRole("textbox", { name: "Open in Finder", exact: true }).fill(finderBefore)
  await page.getByRole("textbox", { name: "Open in Finder", exact: true }).blur()
  await expect.poll(async () => JSON.parse(await readFile(keybindings, "utf8")).openInFinder.join(", ")).toBe(finderBefore)
})
