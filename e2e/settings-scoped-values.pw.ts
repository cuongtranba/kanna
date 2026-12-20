import { createHash } from "node:crypto"
import { readdir, readFile } from "node:fs/promises"
import { join } from "node:path"
import { test, expect, type Page } from "@playwright/test"
import { bootKanna, type KannaBoot } from "./boot"
import { seedWorkspace } from "./workspace-fixture"

const ENV_VALUE = "fixture-env-value-not-real-0000"
const HEADER_VALUE = "fixture-header-value-not-real-0000"
const SAVED_INSTRUCTIONS = "Fixture instructions that were saved."
const UNSAVED_INSTRUCTIONS = "Fixture instructions that were never saved."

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

async function openSection(page: Page, id: string) {
  await page.goto(`${started().baseUrl}/settings/${id}`)
  await expect(page.locator("[aria-current=page]").first()).toBeVisible()
}

function fieldUnder(page: Page, label: string) {
  return page.locator("div.grid", { has: page.getByText(label, { exact: true }) }).locator("textarea")
}

const ENV_LABEL = "Env (KEY=value, one per line)"
const HEADERS_LABEL = "Headers (Key: value, one per line)"

async function storedFiles(): Promise<Map<string, string>> {
  const home = started().kannaHome
  const digests = new Map<string, string>()
  for (const entry of await readdir(home, { withFileTypes: true, recursive: true })) {
    if (!entry.isFile() || entry.name.endsWith(".log")) continue
    const path = join(entry.parentPath, entry.name)
    if (path.includes(`${join("Library", "Caches")}`)) continue
    digests.set(path, createHash("sha256").update(await readFile(path)).digest("hex"))
  }
  return digests
}

async function filesHolding(needle: string): Promise<string[]> {
  const found: string[] = []
  for (const path of (await storedFiles()).keys()) if ((await readFile(path)).includes(needle)) found.push(path)
  return found
}

async function addServer(page: Page, name: string, fill: () => Promise<void>) {
  await page.getByRole("button", { name: "Add server" }).first().click()
  await expect(page.getByRole("heading", { name: "Add MCP server" })).toBeVisible()
  await page.getByPlaceholder("fs").fill(name)
  await fill()
  await page.getByRole("button", { name: "Add server" }).last().click()
  await expect(page.getByRole("listitem").filter({ hasText: name })).toBeVisible()
}

async function expectListHidesSecrets(page: Page) {
  await expect(page.getByRole("heading", { name: "Custom MCP servers" })).toBeVisible()
  const text = await page.locator("body").innerText()
  expect(text).not.toContain(ENV_VALUE)
  expect(text).not.toContain(HEADER_VALUE)
  expect(await page.content()).not.toContain(ENV_VALUE)
  expect(await page.content()).not.toContain(HEADER_VALUE)
}

test("synthetic MCP env and header values stay with their own server: the server list never renders them, each server's editor holds only its own, and a reload keeps both", async ({ page }) => {
  await openSection(page, "mcp-servers")
  await addServer(page, "fixture-env", async () => {
    await page.getByPlaceholder("/usr/local/bin/mcp-filesystem").fill("/usr/bin/false")
    await fieldUnder(page, "Env (KEY=value, one per line)").fill(`FIXTURE_ENV=${ENV_VALUE}`)
  })
  await addServer(page, "fixture-header", async () => {
    await page.getByRole("combobox").first().click()
    await page.getByRole("option", { name: "http (Streamable HTTP)" }).click()
    await page.getByPlaceholder("https://example.com/mcp").fill("http://127.0.0.1:9/mcp")
    await fieldUnder(page, "Headers (Key: value, one per line)").fill(`X-Fixture: ${HEADER_VALUE}`)
  })
  await expectListHidesSecrets(page)
  await page.reload()
  await expectListHidesSecrets(page)

  await page.getByRole("button", { name: "Edit fixture-env" }).click()
  await expect(page.getByRole("list", { name: `${ENV_LABEL}, values hidden` })).toHaveText("FIXTURE_ENV=••••••••")
  expect(await page.content()).not.toContain(ENV_VALUE)
  await page.getByRole("button", { name: "Show values" }).click()
  await expect(fieldUnder(page, ENV_LABEL)).toHaveValue(`FIXTURE_ENV=${ENV_VALUE}`)
  expect(await page.content()).not.toContain(HEADER_VALUE)
  await page.getByRole("button", { name: "Hide values" }).click()
  await expect(page.getByRole("list", { name: `${ENV_LABEL}, values hidden` })).toHaveText("FIXTURE_ENV=••••••••")
  expect(await page.content()).not.toContain(ENV_VALUE)
  await page.getByRole("button", { name: "Cancel" }).click()

  await page.getByRole("button", { name: "Edit fixture-header" }).click()
  await expect(page.getByRole("list", { name: `${HEADERS_LABEL}, values hidden` })).toHaveText("X-Fixture: ••••••••")
  expect(await page.content()).not.toContain(HEADER_VALUE)
  await page.getByRole("button", { name: "Show values" }).click()
  await expect(fieldUnder(page, HEADERS_LABEL)).toHaveValue(`X-Fixture: ${HEADER_VALUE}`)
  expect(await page.content()).not.toContain(ENV_VALUE)
  await fieldUnder(page, HEADERS_LABEL).fill("X-Fixture: changed-then-cancelled")
  await page.getByRole("button", { name: "Cancel" }).click()
  await page.reload()
  await page.getByRole("button", { name: "Edit fixture-header" }).click()
  await expect(page.getByRole("list", { name: `${HEADERS_LABEL}, values hidden` })).toHaveText("X-Fixture: ••••••••")
  await page.getByRole("button", { name: "Show values" }).click()
  await expect(fieldUnder(page, HEADERS_LABEL)).toHaveValue(`X-Fixture: ${HEADER_VALUE}`)
  await page.getByRole("button", { name: "Cancel" }).click()
})

test("saving a server whose env stays hidden keeps the env value, stores no mask, and leaves another server's stored header untouched", async ({ page }) => {
  await openSection(page, "mcp-servers")
  const envValue = "fixture-env-value-not-real-0001"
  const headerValue = "fixture-header-value-not-real-0001"
  await addServer(page, "fixture-keep-env", async () => {
    await page.getByPlaceholder("/usr/local/bin/mcp-filesystem").fill("/usr/bin/false")
    await fieldUnder(page, ENV_LABEL).fill(`FIXTURE_ENV=${envValue}`)
  })
  await addServer(page, "fixture-keep-header", async () => {
    await page.getByRole("combobox").first().click()
    await page.getByRole("option", { name: "http (Streamable HTTP)" }).click()
    await page.getByPlaceholder("https://example.com/mcp").fill("http://127.0.0.1:9/mcp")
    await fieldUnder(page, HEADERS_LABEL).fill(`X-Fixture: ${headerValue}`)
  })
  await expect.poll(() => filesHolding(headerValue)).toHaveLength(1)
  await page.reload()
  await page.getByRole("button", { name: "Edit fixture-keep-env" }).click()
  await expect(page.getByRole("list", { name: `${ENV_LABEL}, values hidden` })).toHaveText("FIXTURE_ENV=••••••••")
  await page.getByPlaceholder("/usr/local/bin/mcp-filesystem").fill("/usr/bin/true")
  await page.getByRole("button", { name: "Save changes" }).click()
  await expect(page.getByRole("listitem").filter({ hasText: "fixture-keep-env" })).toBeVisible()
  await expect.poll(() => filesHolding("/usr/bin/true")).toHaveLength(1)
  expect(await filesHolding("••••")).toEqual([])
  expect(await filesHolding(envValue)).toHaveLength(1)
  expect(await filesHolding(headerValue)).toHaveLength(1)
  await page.reload()
  await page.getByRole("button", { name: "Edit fixture-keep-env" }).click()
  await page.getByRole("button", { name: "Show values" }).click()
  await expect(fieldUnder(page, ENV_LABEL)).toHaveValue(`FIXTURE_ENV=${envValue}`)
  await page.getByRole("button", { name: "Cancel" }).click()
  await page.getByRole("button", { name: "Edit fixture-keep-header" }).click()
  await page.getByRole("button", { name: "Show values" }).click()
  await expect(fieldUnder(page, HEADERS_LABEL)).toHaveValue(`X-Fixture: ${headerValue}`)
})

test("a revealed, edited and cancelled MCP env writes nothing to Kanna's stored files", async ({ page }) => {
  await openSection(page, "mcp-servers")
  const envValue = "fixture-env-value-not-real-0002"
  await addServer(page, "fixture-cancel-env", async () => {
    await page.getByPlaceholder("/usr/local/bin/mcp-filesystem").fill("/usr/bin/false")
    await fieldUnder(page, ENV_LABEL).fill(`FIXTURE_ENV=${envValue}`)
  })
  await expect.poll(() => filesHolding(envValue)).toHaveLength(1)
  await page.reload()
  await expect(page.getByRole("button", { name: "Edit fixture-cancel-env" })).toBeVisible()
  const before = await storedFiles()
  await page.getByRole("button", { name: "Edit fixture-cancel-env" }).click()
  await page.getByRole("button", { name: "Show values" }).click()
  await fieldUnder(page, ENV_LABEL).fill("FIXTURE_ENV=fixture-env-value-not-real-9999")
  await page.getByRole("button", { name: "Cancel" }).click()
  await page.reload()
  await expect(page.getByRole("button", { name: "Edit fixture-cancel-env" })).toBeVisible()
  expect(await storedFiles()).toEqual(before)
})

const EXPLICIT_SAVE_SECTIONS = ["subagents", "instructions", "remote-mcp", "service-bus"]

async function markEditableFields(page: Page): Promise<number> {
  return await page.evaluate(() => {
    const fields = [...document.querySelectorAll("input:not([type=checkbox]):not([type=radio]):not([type=search]):not([type=password]):not(:disabled):not([role=searchbox]), textarea:not(:disabled)")]
      .filter((field) => field.closest("nav,[data-sidebar],[role=dialog]") === null && field.getClientRects().length > 0)
    for (const field of fields) field.setAttribute("data-e2e-editable", "")
    return fields.length
  })
}

for (const id of EXPLICIT_SAVE_SECTIONS) {
  test(`unsaved edits in every ${id} field write nothing to Kanna's stored files and are gone after a reload`, async ({ page }) => {
    await openSection(page, id)
    const fields = page.locator("[data-e2e-editable]")
    await expect.poll(() => markEditableFields(page)).toBeGreaterThan(0)
    const shown = await fields.evaluateAll((elements) => elements.map((element) => element instanceof HTMLInputElement || element instanceof HTMLTextAreaElement ? element.value : ""))
    const before = await storedFiles()
    for (const field of await fields.all()) {
      if (!(await field.isVisible())) continue
      await field.click()
      await page.keyboard.press("End")
      await page.keyboard.type((await field.getAttribute("type")) === "number" ? "7" : "z")
    }
    await page.reload()
    await expect(page.locator("[aria-current=page]").first()).toBeVisible()
    await expect.poll(() => markEditableFields(page)).toBe(shown.length)
    await expect.poll(() => fields.evaluateAll((elements) => elements.map((element) => element instanceof HTMLInputElement || element instanceof HTMLTextAreaElement ? element.value : ""))).toEqual(shown)
    expect(await storedFiles()).toEqual(before)
  })
}

test("a synthetic provider token is stored but never shown, before or after a reload: its row names it only by label and last four characters", async ({ page }) => {
  const token = "fixture-provider-token-not-real-0000"
  await openSection(page, "providers")
  await page.getByRole("textbox", { name: "Token label" }).fill("Fixture token")
  await page.getByLabel("Token or API key").fill(token)
  await page.getByRole("button", { name: "Add token" }).click()
  await expect(page.getByLabel("Token or API key")).toHaveValue("")
  await expect.poll(() => filesHolding(token)).toHaveLength(1)
  expect(await page.content()).not.toContain(token)
  await page.reload()
  await expect(page.getByText("Fixture token", { exact: true })).toBeVisible()
  await expect(page.getByText("…0000", { exact: true })).toBeVisible()
  expect(await page.content()).not.toContain(token)
})

test("an unsaved Global instructions edit is dropped by a reload while the saved text stays", async ({ page }) => {
  await openSection(page, "instructions")
  const field = page.getByRole("textbox", { name: "Global instructions" })
  await field.fill(SAVED_INSTRUCTIONS)
  await page.getByRole("button", { name: "Save" }).click()
  await expect(page.getByRole("button", { name: "Saved" })).toBeVisible()
  await field.fill(UNSAVED_INSTRUCTIONS)
  await page.reload()
  await expect(page.getByRole("textbox", { name: "Global instructions" })).toHaveValue(SAVED_INSTRUCTIONS)
})
