import { createHash } from "node:crypto"
import { mkdir, readdir, readFile, writeFile } from "node:fs/promises"
import { join } from "node:path"
import { test, expect, type Page } from "@playwright/test"
import { bootKanna, type KannaBoot } from "#e2e/boot.ts"
import { seedWorkspace } from "#e2e/workspace-fixture.ts"

const ENV_VALUE = "fixture-env-value-not-real-0000"
const HEADER_VALUE = "fixture-header-value-not-real-0000"
const SAVED_INSTRUCTIONS = "Fixture instructions that were saved."
const UNSAVED_INSTRUCTIONS = "Fixture instructions that were never saved."
const MULTILINE_ENV = {
  FIXTURE_PEM: "-----BEGIN FIXTURE KEY-----\nfixture-fragment-not-real=fixture-tail-0003\n-----END FIXTURE KEY-----",
  FIXTURE_SPACED: "  fixture spaced value 0003  ",
}
const EDIT_ENV = { FIXTURE_PEM: MULTILINE_ENV.FIXTURE_PEM, FIXTURE_KEEP: "fixture keep 0003" }
const SPACED_HEADERS = { "X-Fixture": "Bearer fixture:token  0003", "X-Fixture-Two": "fixture-two 0003" }
const SECRET_FRAGMENTS = ["BEGIN FIXTURE KEY", "fixture-fragment-not-real", "fixture-tail-0003", "END FIXTURE KEY", "fixture spaced value", "fixture:token", "fixture-two 0003"]
const SEEDED_AT = "2026-01-01T00:00:00.000Z"

function settingsPath(home: string): string {
  return join(home, ".kanna", "data", "settings.json")
}

async function seedMcpServers(home: string) {
  const existing = await readFile(settingsPath(home), "utf8").then((text) => JSON.parse(text)).catch(() => ({}))
  const servers = [
    { id: "fixture-multiline-id", name: "fixture-multiline", transport: "stdio", command: "/usr/bin/false", args: [], env: MULTILINE_ENV, enabled: true, skills: true, createdAt: SEEDED_AT, updatedAt: SEEDED_AT },
    { id: "fixture-spaced-headers-id", name: "fixture-spaced-headers", transport: "http", url: "http://127.0.0.1:9/mcp", headers: SPACED_HEADERS, enabled: true, skills: true, createdAt: SEEDED_AT, updatedAt: SEEDED_AT },
    { id: "fixture-pem-edit-id", name: "fixture-pem-edit", transport: "stdio", command: "/usr/bin/false", args: [], env: EDIT_ENV, enabled: true, skills: true, createdAt: SEEDED_AT, updatedAt: SEEDED_AT },
    { id: "fixture-pem-rewrite-id", name: "fixture-pem-rewrite", transport: "stdio", command: "/usr/bin/false", args: [], env: EDIT_ENV, enabled: true, skills: true, createdAt: SEEDED_AT, updatedAt: SEEDED_AT },
  ]
  await mkdir(join(home, ".kanna", "data"), { recursive: true })
  await writeFile(settingsPath(home), JSON.stringify({ ...existing, customMcpServers: servers }, null, 2))
}

let boot: KannaBoot | undefined

test.beforeAll(async () => {
  boot = await bootKanna({ seed: async (home) => { await seedWorkspace(home, 0); await seedMcpServers(home) } })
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

async function storedServer(name: string) {
  const settings = JSON.parse(await readFile(settingsPath(started().kannaHome), "utf8"))
  const servers: Array<{ name: string; command?: string; url?: string; env?: Record<string, string>; headers?: Record<string, string> }> = settings.customMcpServers
  const server = servers.find((entry) => entry.name === name)
  if (!server) throw new Error(`no stored server ${name}`)
  return server
}

async function expectNoSecretFragment(page: Page) {
  const shown = [await page.locator("body").innerText(), await page.content(), await page.locator("body").ariaSnapshot()].join("\n")
  for (const fragment of SECRET_FRAGMENTS) expect(shown).not.toContain(fragment)
}

test("a hidden env value that spans several lines, or holds the separator or inner spaces, shows no fragment, and saving an unrelated change keeps env and headers exactly as stored", async ({ page }) => {
  await openSection(page, "mcp-servers")
  await page.getByRole("button", { name: "Edit fixture-multiline", exact: true }).click()
  await expect(page.getByRole("list", { name: `${ENV_LABEL}, values hidden` }).getByRole("listitem")).toHaveText(["FIXTURE_PEM=••••••••", "FIXTURE_SPACED=••••••••"])
  await expectNoSecretFragment(page)
  await page.getByPlaceholder("/usr/local/bin/mcp-filesystem").fill("/usr/bin/true")
  await page.getByRole("button", { name: "Save changes" }).click()
  await expect(page.getByRole("button", { name: "Edit fixture-multiline", exact: true })).toBeVisible()
  await expect.poll(async () => (await storedServer("fixture-multiline")).command).toBe("/usr/bin/true")
  expect((await storedServer("fixture-multiline")).env).toEqual(MULTILINE_ENV)

  await page.getByRole("button", { name: "Edit fixture-spaced-headers" }).click()
  await expect(page.getByRole("list", { name: `${HEADERS_LABEL}, values hidden` }).getByRole("listitem")).toHaveText(["X-Fixture: ••••••••", "X-Fixture-Two: ••••••••"])
  await expectNoSecretFragment(page)
  await page.getByPlaceholder("https://example.com/mcp").fill("http://127.0.0.1:9/mcp-changed")
  await page.getByRole("button", { name: "Save changes" }).click()
  await expect.poll(async () => (await storedServer("fixture-spaced-headers")).url).toBe("http://127.0.0.1:9/mcp-changed")
  expect((await storedServer("fixture-spaced-headers")).headers).toEqual(SPACED_HEADERS)
  expect(await filesHolding("••••")).toEqual([])

  await page.reload()
  await page.getByRole("button", { name: "Edit fixture-multiline", exact: true }).click()
  await page.getByRole("button", { name: "Show values" }).click()
  const env = page.getByRole("textbox", { name: ENV_LABEL })
  await env.fill(`${await env.inputValue()}\nFIXTURE_ADDED=fixture-added-0003`)
  await page.getByRole("button", { name: "Save changes" }).click()
  await expect.poll(async () => (await storedServer("fixture-multiline")).env).toEqual({ ...MULTILINE_ENV, FIXTURE_ADDED: "fixture-added-0003" })

  await page.reload()
  await expect(page.getByRole("button", { name: "Edit fixture-multiline", exact: true })).toBeVisible()
  const before = await storedFiles()
  await page.getByRole("button", { name: "Edit fixture-multiline", exact: true }).click()
  await page.getByRole("button", { name: "Show values" }).click()
  await page.getByRole("textbox", { name: ENV_LABEL }).fill("FIXTURE_ONLY=fixture-cancelled-0003")
  await page.getByRole("button", { name: "Cancel" }).click()
  await page.reload()
  await expect(page.getByRole("button", { name: "Edit fixture-multiline", exact: true })).toBeVisible()
  expect(await storedFiles()).toEqual(before)
})

test("editing one line of a stored multi-line env value or leaving part of it behind is refused with a message naming the key and writes nothing, while editing or deleting whole entries changes only those keys", async ({ page }) => {
  await openSection(page, "mcp-servers")
  const before = await storedFiles()
  await page.getByRole("button", { name: "Edit fixture-pem-edit" }).click()
  await page.getByRole("button", { name: "Show values" }).click()
  const env = page.getByRole("textbox", { name: ENV_LABEL })
  const original = await env.inputValue()
  const refusals = [
    [original.replace("-----END FIXTURE KEY-----", "-----END FIXTURE KEY----- edited"), "FIXTURE_PEM"],
    [original.replace(/^FIXTURE_PEM=[^\n]*\n/, ""), "FIXTURE_PEM"],
  ]
  for (const [text, named] of refusals) {
    await env.fill(text)
    await page.getByRole("button", { name: "Save changes" }).click()
    await expect(page.getByRole("alert")).toContainText(named)
    await expect(env).toHaveValue(text)
    expect(await storedFiles()).toEqual(before)
  }

  await env.fill(original.replace("FIXTURE_KEEP=fixture keep 0003", "FIXTURE_KEEP=fixture keep edited 0003"))
  await page.getByRole("button", { name: "Save changes" }).click()
  await expect.poll(async () => (await storedServer("fixture-pem-edit")).env).toEqual({ ...EDIT_ENV, FIXTURE_KEEP: "fixture keep edited 0003" })

  await page.getByRole("button", { name: "Edit fixture-pem-edit" }).click()
  await page.getByRole("button", { name: "Show values" }).click()
  await env.fill("FIXTURE_KEEP=fixture keep edited 0003")
  await page.getByRole("button", { name: "Save changes" }).click()
  await expect.poll(async () => (await storedServer("fixture-pem-edit")).env).toEqual({ FIXTURE_KEEP: "fixture keep edited 0003" })
  expect((await storedServer("fixture-multiline")).env?.FIXTURE_PEM).toBe(MULTILINE_ENV.FIXTURE_PEM)
})

test("rewriting every line of a stored multi-line env value, or its key line together with the continuation that holds =, never turns a continuation into a new key: Save refuses with a message naming the key and writes nothing, and deleting the whole entry changes only that key", async ({ page }) => {
  await openSection(page, "mcp-servers")
  const before = await storedFiles()
  await page.getByRole("button", { name: "Edit fixture-pem-rewrite" }).click()
  await page.getByRole("button", { name: "Show values" }).click()
  const env = page.getByRole("textbox", { name: ENV_LABEL })
  const original = await env.inputValue()
  const everyLine = original
    .replace("-----BEGIN FIXTURE KEY-----", "-----BEGIN FIXTURE KEY 2-----")
    .replace("fixture-fragment-not-real=fixture-tail-0003", "fixture-fragment-not-real=fixture-tail-0004")
    .replace("-----END FIXTURE KEY-----", "-----END FIXTURE KEY 2-----")
  const keyAndContinuation = original
    .replace("-----BEGIN FIXTURE KEY-----", "-----BEGIN FIXTURE KEY 2-----")
    .replace("fixture-fragment-not-real=fixture-tail-0003", "fixture-fragment-not-real=fixture-tail-0004")
  for (const text of [everyLine, keyAndContinuation]) {
    await env.fill(text)
    await page.getByRole("button", { name: "Save changes" }).click()
    await expect(page.getByRole("alert")).toContainText("FIXTURE_PEM")
    await expect(env).toHaveValue(text)
    expect(await storedFiles()).toEqual(before)
  }

  await env.fill(original.split("\n").filter((line) => line.startsWith("FIXTURE_KEEP=")).join("\n"))
  await page.getByRole("button", { name: "Save changes" }).click()
  await expect.poll(async () => (await storedServer("fixture-pem-rewrite")).env).toEqual({ FIXTURE_KEEP: EDIT_ENV.FIXTURE_KEEP })
  expect((await storedServer("fixture-multiline")).env?.FIXTURE_PEM).toBe(MULTILINE_ENV.FIXTURE_PEM)
})

test("after one server's env was shown, opening another server or a new one never renders the shown values, not even in its first frame, and Save writes to the server that is open", async ({ page }) => {
  const leaks: string[] = []
  await page.exposeFunction("reportSecretLeak", (text: string) => { leaks.push(text) })
  await openSection(page, "mcp-servers")
  await page.evaluate((fragments) => {
    const report = Reflect.get(window, "reportSecretLeak")
    const check = (text: string) => { for (const fragment of fragments) if (text.includes(fragment)) report(fragment) }
    new MutationObserver((records) => {
      for (const record of records) {
        if (record.type === "characterData") check(record.target.textContent ?? "")
        for (const node of record.addedNodes) {
          check(node.textContent ?? "")
          if (node instanceof Element) for (const field of node.querySelectorAll("textarea, input")) if (field instanceof HTMLTextAreaElement || field instanceof HTMLInputElement) check(field.value)
          if (node instanceof HTMLTextAreaElement || node instanceof HTMLInputElement) check(node.value)
        }
      }
    }).observe(document.body, { subtree: true, childList: true, characterData: true })
  }, SECRET_FRAGMENTS.filter((fragment) => !fragment.includes("fixture-two") && !fragment.includes("fixture:token")))

  const showMultiline = async () => {
    await page.getByRole("button", { name: "Edit fixture-multiline", exact: true }).click()
    await page.getByRole("button", { name: "Show values" }).click()
    await expect(page.getByRole("textbox", { name: ENV_LABEL })).toHaveValue(/fixture-tail-0003/)
    await page.getByRole("button", { name: "Cancel" }).click()
    await expect(page.getByRole("heading", { name: "Custom MCP servers" })).toBeVisible()
    leaks.length = 0
  }

  await showMultiline()
  await page.getByRole("button", { name: "Edit fixture-spaced-headers" }).click()
  await expect(page.getByRole("heading", { name: "Edit MCP server" })).toBeVisible()
  await expect(page.getByRole("list", { name: `${HEADERS_LABEL}, values hidden` })).toBeVisible()
  await expect(page.getByRole("button", { name: "Hide values" })).toHaveCount(0)
  expect(leaks).toEqual([])
  await page.getByPlaceholder("https://example.com/mcp").fill("http://127.0.0.1:9/mcp-owner")
  await page.getByRole("button", { name: "Save changes" }).click()
  await expect.poll(async () => (await storedServer("fixture-spaced-headers")).url).toBe("http://127.0.0.1:9/mcp-owner")
  expect((await storedServer("fixture-spaced-headers")).headers).toEqual(SPACED_HEADERS)
  expect((await storedServer("fixture-multiline")).command).not.toBe("http://127.0.0.1:9/mcp-owner")

  await showMultiline()
  await page.getByRole("button", { name: "Add server" }).first().click()
  await expect(page.getByRole("heading", { name: "Add MCP server" })).toBeVisible()
  await expect(page.getByPlaceholder("fs")).toHaveValue("")
  await expect(page.getByRole("textbox", { name: ENV_LABEL })).toHaveValue("")
  expect(leaks).toEqual([])
  await page.getByRole("button", { name: "Cancel" }).click()
})

test("the Show values toggle is reached and pressed with the keyboard, keeps focus, and names the field it reveals", async ({ page }) => {
  await openSection(page, "mcp-servers")
  await page.getByRole("button", { name: "Edit fixture-spaced-headers" }).click()
  const toggle = page.getByRole("button", { name: "Show values" })
  await toggle.focus()
  await expect(toggle).toHaveAttribute("aria-pressed", "false")
  await page.keyboard.press("Enter")
  const hide = page.getByRole("button", { name: "Hide values" })
  await expect(hide).toBeFocused()
  await expect(hide).toHaveAttribute("aria-pressed", "true")
  await expect(page.getByRole("textbox", { name: HEADERS_LABEL })).toHaveValue(/X-Fixture-Two: fixture-two 0003/)
  await page.keyboard.press("Space")
  await expect(page.getByRole("button", { name: "Show values" })).toBeFocused()
  await expect(page.getByRole("textbox", { name: HEADERS_LABEL })).toHaveCount(0)
  await page.getByRole("button", { name: "Cancel" }).click()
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
