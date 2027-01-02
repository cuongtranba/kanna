import { execFileSync } from "node:child_process"
import { cp, mkdir, readFile, writeFile } from "node:fs/promises"
import { join } from "node:path"
import { chromium, type Browser, type Locator, type Page } from "playwright"
import { bootKanna, type KannaBoot } from "#e2e/boot.ts"
import { writeFixtureScenarios, type FixtureScenario } from "#e2e/fixture-agent/index.ts"
import { SESSION_ID as REPORT_SESSION, seedGenUIReport } from "#e2e/genui-fixture.ts"

const REPO_ROOT = join(import.meta.dirname, "..")
const README_DIR = join(REPO_ROOT, "assets")
const WIKI_DIR = join(REPO_ROOT, "wiki", "public", "screenshots")
const DEBUG_DIR = process.env.KANNA_SHOTS_DEBUG_DIR
const ONLY = process.env.KANNA_SHOTS_ONLY?.split(",")
const THEMES = ["light", "dark"] as const
type Theme = (typeof THEMES)[number]
const VIEWPORT = { width: 1440, height: 900 }
const MODEL = "claude-opus-5-5"
const MINUTE = 60_000
const HOUR = 60 * MINUTE

const INVOICE_BEFORE = `import type { Invoice, Line } from "./types"

const TAX_RATE = 0.0825

export function lineTotal(line: Line): number {
  return Math.round(line.unitPrice * line.quantity * (1 + TAX_RATE) * 100) / 100
}

export function invoiceTotal(invoice: Invoice): number {
  return invoice.lines.reduce((sum, line) => sum + lineTotal(line), 0)
}
`
const OLD_BODY = `export function lineTotal(line: Line): number {
  return Math.round(line.unitPrice * line.quantity * (1 + TAX_RATE) * 100) / 100
}

export function invoiceTotal(invoice: Invoice): number {
  return invoice.lines.reduce((sum, line) => sum + lineTotal(line), 0)
}`
const NEW_BODY = `export function lineSubtotal(line: Line): number {
  return line.unitPrice * line.quantity
}

export function invoiceTotal(invoice: Invoice): number {
  const subtotal = invoice.lines.reduce((sum, line) => sum + lineSubtotal(line), 0)
  return Math.round(subtotal * (1 + TAX_RATE) * 100) / 100
}`
const TEST_BEFORE = `import { expect, test } from "bun:test"
import { invoiceTotal } from "./invoice"

test("totals a single line", () => {
  expect(invoiceTotal({ lines: [{ unitPrice: 10, quantity: 1 }] })).toBe(10.83)
})
`
const TEST_MARK = `test("totals a single line", () => {`
const TEST_AFTER = `test("rounds once across three lines", () => {
  const line = { unitPrice: 0.31, quantity: 1 }
  expect(invoiceTotal({ lines: [line, line, line] })).toBe(1.01)
})

${TEST_MARK}`

const FOLLOW_UP = "Add a regression test for the three-line case."
const RUNNING_PROMPT = "Backfill the missing tax IDs on last quarter's invoices."
const PLAN_PROMPT = "Restructure the getting-started guide around the first deploy."
const SCENARIOS: Record<string, FixtureScenario> = {
  [FOLLOW_UP]: {
    reply: "Added `rounds once across three lines` to `src/invoice.test.ts`. It fails on the old per-line rounding and passes now; the full suite is green.",
    edit: { file: "src/invoice.test.ts", before: TEST_MARK, after: TEST_AFTER },
  },
  [RUNNING_PROMPT]: { hold: "I found 214 invoices without a tax ID. I'm matching them against the customer records in batches of 50." },
  [PLAN_PROMPT]: {
    plan: "## Restructure the getting-started guide\n\n1. Open with a five-minute deploy, before any concepts.\n2. Move **Configuration** and **Environments** behind the first deploy.\n3. Split the troubleshooting list into one page per error.\n4. Redirect the three old URLs so existing links keep working.\n\nNo page is deleted; four are moved and two are new.",
  },
}

interface SeedSession {
  id: string
  project: string
  ageMs: number
  records: (cwd: string) => object[]
}

const uuid = (n: number) => `d0c5ca97-0000-4000-8000-${n.toString(16).padStart(12, "0")}`
const text = (value: string) => ({ role: "assistant", content: [{ type: "text", text: value }] })
const tool = (id: string, name: string, input: object) => ({ role: "assistant", content: [{ type: "tool_use", id, name, input }] })
const result = (id: string, content: string) => ({ role: "user", content: [{ type: "tool_result", tool_use_id: id, content }] })
const ask = (content: string) => ({ role: "user", content })

const ROUNDING: SeedSession = {
  id: uuid(1),
  project: "storefront",
  ageMs: 9 * MINUTE,
  records: (cwd) => [
    ask("Invoice totals are off by a cent on some orders. Find the cause and fix it."),
    text("I'll find where totals are rounded, then reproduce the difference with a small order."),
    tool("t-grep", "Grep", { pattern: "Math.round", path: join(cwd, "src") }),
    result("t-grep", "src/invoice.ts:6:  return Math.round(line.unitPrice * line.quantity * (1 + TAX_RATE) * 100) / 100\nsrc/cart.ts:18:  return Math.round(weight * 10) / 10"),
    tool("t-read", "Read", { file_path: join(cwd, "src/invoice.ts") }),
    result("t-read", INVOICE_BEFORE),
    tool("t-repro", "Bash", { command: "bun test src/invoice.test.ts", description: "Run the invoice tests" }),
    result("t-repro", "src/invoice.test.ts:\n(pass) totals a single line\n\n 1 pass\n 0 fail"),
    text("The cause is in `lineTotal`: it rounds every line after adding tax, so each line can lose or gain half a cent. Three lines at $0.31 come to **$1.02** instead of **$1.01**.\n\nI'll keep the lines unrounded and round once, on the invoice total."),
    tool("t-edit", "Edit", { file_path: "src/invoice.ts", old_string: OLD_BODY, new_string: NEW_BODY }),
    result("t-edit", `The file ${join(cwd, "src/invoice.ts")} has been updated successfully.`),
    tool("t-test", "Bash", { command: "bun test", description: "Run the full test suite" }),
    result("t-test", "src/invoice.test.ts:\n(pass) totals a single line\nsrc/cart.test.ts:\n(pass) rounds shipping weight to one decimal\n(pass) applies the free-shipping threshold\n\n 3 pass\n 0 fail\nRan 3 tests across 2 files. [41.00ms]"),
    text("Fixed. The invoice now rounds once, on the total.\n\n| Order | Before | After |\n| --- | --- | --- |\n| 3 × $0.31 | $1.02 | $1.01 |\n| 1 × $10.00 | $10.83 | $10.83 |\n\n- `lineTotal` is replaced by `lineSubtotal`, which no longer rounds.\n- `invoiceTotal` applies tax and rounds the sum.\n- All 3 tests pass."),
  ],
}

const SHORT_SESSIONS: SeedSession[] = [
  { id: uuid(2), project: "storefront", ageMs: 3 * HOUR, records: () => [ask("Add Apple Pay to the checkout sheet"), text("Apple Pay is now the first option on the checkout sheet when the device supports it. I reused the existing payment-intent endpoint, so no server change was needed.")] },
  { id: uuid(3), project: "billing-api", ageMs: 5 * HOUR, records: () => [ask("Verify webhook signatures with the new signing secret"), text("The webhook handler now checks the `v2` signature first and falls back to `v1` until the old secret is retired. Replayed deliveries older than five minutes are rejected.")] },
  { id: uuid(4), project: "docs-site", ageMs: 26 * HOUR, records: () => [ask("Fix the broken links in the API reference"), text("I fixed 14 broken links. Nine pointed at the old `/v1/` paths and five at pages that were renamed; each now has a redirect as well.")] },
  { id: uuid(5), project: "billing-api", ageMs: 2 * 24 * HOUR, records: () => [ask("Why is the nightly reconciliation job slow?"), text("The job loads every ledger row for each account. Batching the query by account range brings a full run from 41 minutes to under 4.")] },
]

const SUBAGENTS = [
  { name: "reviewer", description: "Reviews a diff for bugs and risky changes before it is committed.", provider: "claude", model: "claude-opus-5-5", systemPrompt: "Review the diff you are given. Report only defects you can point to." },
  { name: "test-writer", description: "Writes focused regression tests for a described bug.", provider: "claude", model: "claude-sonnet-5", systemPrompt: "Write the smallest test that fails before the fix and passes after it." },
  { name: "researcher", description: "Reads the codebase and answers where and how something is implemented.", provider: "claude", model: "claude-haiku-5", systemPrompt: "Answer with file paths and line numbers. Do not edit files." },
]

function git(cwd: string, args: string[]) {
  execFileSync("git", args, { cwd, stdio: "ignore", env: { PATH: process.env.PATH ?? "", HOME: cwd, GIT_TERMINAL_PROMPT: "0", GIT_CONFIG_GLOBAL: "/dev/null", GIT_CONFIG_NOSYSTEM: "1", GIT_AUTHOR_NAME: "Kanna Docs", GIT_AUTHOR_EMAIL: "docs@kanna.invalid", GIT_COMMITTER_NAME: "Kanna Docs", GIT_COMMITTER_EMAIL: "docs@kanna.invalid" } })
}

const projectDir = (home: string, name: string) => join(home, "work", name)
const sessionDir = (home: string, cwd: string) => join(home, ".claude", "projects", cwd.replace(/[^a-zA-Z0-9]/g, "-"))

async function writeSession(home: string, session: SeedSession): Promise<void> {
  const cwd = projectDir(home, session.project)
  const start = Date.now() - session.ageMs
  const lines = session.records(cwd).map((message, index) => {
    const role = "role" in message && message.role === "assistant" ? "assistant" : "user"
    return JSON.stringify({ sessionId: session.id, cwd, version: "2.1.0", type: role, uuid: `${session.id}-${String(index)}`, timestamp: new Date(start + index * 4_000).toISOString(), message: role === "assistant" ? { id: `${session.id}-m${String(index)}`, model: MODEL, ...message } : message })
  })
  await mkdir(sessionDir(home, cwd), { recursive: true })
  await writeFile(join(sessionDir(home, cwd), `${session.id}.jsonl`), lines.join("\n") + "\n")
}

async function seed(home: string): Promise<void> {
  for (const name of ["storefront", "billing-api", "docs-site", "finance-reports"]) await mkdir(join(projectDir(home, name), "src"), { recursive: true })
  const storefront = projectDir(home, "storefront")
  await writeFile(join(storefront, "src/invoice.ts"), INVOICE_BEFORE)
  await writeFile(join(storefront, "src/invoice.test.ts"), TEST_BEFORE)
  await writeFile(join(storefront, "src/cart.ts"), "export function shippingWeight(weight: number): number {\n  return Math.round(weight * 10) / 10\n}\n")
  await writeFile(join(storefront, "README.md"), "# storefront\n")
  for (const name of ["storefront", "billing-api", "docs-site"]) await writeFile(join(projectDir(home, name), "package.json"), JSON.stringify({ name, private: true }, null, 2) + "\n")
  git(storefront, ["init", "-q", "-b", "main"])
  git(storefront, ["add", "."])
  git(storefront, ["commit", "-q", "-m", "initial"])
  await writeFile(join(storefront, "src/invoice.ts"), INVOICE_BEFORE.replace(OLD_BODY, NEW_BODY))
  await seedGenUIReport(home)
  const reports = projectDir(home, "finance-reports")
  await cp(join(home, "genui-demo", "reports"), join(reports, "reports"), { recursive: true })
  const reportSession = await readFile(join(home, ".claude", "projects", "genui-demo", `${REPORT_SESSION}.jsonl`), "utf8")
  await mkdir(sessionDir(home, reports), { recursive: true })
  await writeFile(join(sessionDir(home, reports), `${uuid(9)}.jsonl`), reportSession.replaceAll(REPORT_SESSION, uuid(9)).replaceAll(join(home, "genui-demo"), reports).replace(/2026-09-01T10:(\d\d)/g, (_, minute: string) => new Date(Date.now() - 20 * HOUR + Number(minute) * MINUTE).toISOString().slice(0, 16)))
  for (const session of [ROUNDING, ...SHORT_SESSIONS]) await writeSession(home, session)
  await writeFixtureScenarios(home, SCENARIOS)
}

async function command(page: Page, id: string, body: object): Promise<Record<string, unknown>> {
  const raw = await page.evaluate(async ({ id, body }) => await new Promise<string>((resolve, reject) => {
    const socket = new WebSocket(location.origin.replace(/^http/, "ws") + "/ws")
    socket.onerror = () => reject(new Error("socket failed"))
    socket.onopen = () => socket.send(JSON.stringify({ v: 1, type: "command", id, command: body }))
    socket.onmessage = (event) => {
      const envelope = JSON.parse(String(event.data))
      if (envelope.id !== id) return
      socket.close()
      resolve(JSON.stringify(envelope))
    }
  }), { id, body })
  const envelope = JSON.parse(raw)
  if (envelope.type !== "ack") throw new Error(id + " failed: " + raw)
  return envelope.result ?? {}
}

async function say(page: Page, baseUrl: string, chatId: string, prompt: string): Promise<void> {
  await page.goto(baseUrl + "/chat/" + chatId)
  await page.getByRole("textbox", { name: "Chat input" }).click()
  await page.keyboard.type(prompt)
  await page.keyboard.press("Enter")
}

interface Demo {
  chats: Record<string, string>
}

async function stage(boot: KannaBoot, browser: Browser): Promise<Demo> {
  const page = await browser.newPage({ viewport: VIEWPORT })
  try {
    await page.goto(boot.baseUrl)
    await page.waitForSelector("[data-sidebar]", { state: "attached" })
    const sessions = [uuid(5), uuid(4), uuid(9), uuid(3), uuid(2), ROUNDING.id]
    const chats: Record<string, string> = {}
    for (const sessionId of sessions) {
      const imported = await command(page, "import-" + sessionId, { type: "sessions.importClaudeSession", sessionIds: [sessionId] })
      const results = imported.results
      const chatId = Array.isArray(results) ? results[0]?.chatId : undefined
      if (typeof chatId !== "string") throw new Error("import failed for " + sessionId)
      chats[sessionId] = chatId
    }
    await command(page, "rename-rounding", { type: "chat.rename", chatId: chats[ROUNDING.id], title: "Fix invoice rounding" })
    await command(page, "rename-report", { type: "chat.rename", chatId: chats[uuid(9)], title: "Revenue against budget" })
    for (const [index, input] of SUBAGENTS.entries()) {
      await command(page, "subagent-" + String(index), { type: "subagent.create", input: { ...input, modelOptions: { reasoningEffort: "high", contextWindow: "200k" }, contextScope: "previous-assistant-reply" } }).catch((error: Error) => { console.warn(error.message) })
    }
    await say(page, boot.baseUrl, chats[ROUNDING.id] ?? "", FOLLOW_UP)
    await page.locator("[data-turn-outcome='completed']").last().waitFor({ state: "visible", timeout: 30_000 })
    const projects = await command(page, "open-billing", { type: "project.open", localPath: projectDir(boot.kannaHome, "billing-api") })
    const docs = await command(page, "open-docs", { type: "project.open", localPath: projectDir(boot.kannaHome, "docs-site") })
    const running = String((await command(page, "create-running", { type: "chat.create", projectId: projects.projectId })).chatId)
    await command(page, "rename-running", { type: "chat.rename", chatId: running, title: "Backfill missing tax IDs" })
    await say(page, boot.baseUrl, running, RUNNING_PROMPT)
    await page.getByText(SCENARIOS[RUNNING_PROMPT]?.hold ?? "", { exact: true }).first().waitFor({ state: "attached", timeout: 30_000 })
    const plan = String((await command(page, "create-plan", { type: "chat.create", projectId: docs.projectId })).chatId)
    await command(page, "rename-plan", { type: "chat.rename", chatId: plan, title: "Restructure the getting-started guide" })
    await say(page, boot.baseUrl, plan, PLAN_PROMPT)
    await page.getByRole("button", { name: "Approve", exact: true }).first().waitFor({ state: "attached", timeout: 30_000 })
    await command(page, "pin", { type: "chat.setPin", chatId: chats[ROUNDING.id], pinned: true })
    return { chats: { ...chats, running, plan } }
  } finally {
    await page.close()
  }
}

interface Shot {
  name: string
  targets: (theme: Theme) => string[]
  path: (demo: Demo) => string
  prepare?: (page: Page) => Promise<void>
  element?: (page: Page) => Locator
  keepFocus?: boolean
  viewport?: { width: number; height: number }
}

const wiki = (name: string) => (theme: Theme) => [join(WIKI_DIR, theme, name + ".png")]
const sessionPath = (demo: Demo) => "/chat/" + (demo.chats[ROUNDING.id] ?? "")
const readme = (theme: Theme) => join(README_DIR, theme === "dark" ? "screenshot.png" : "screenshot-light.png")

async function scrollToTop(page: Page): Promise<void> {
  await page.evaluate(() => {
    for (const el of document.querySelectorAll("*")) {
      if (!(el instanceof HTMLElement)) continue
      const overflowY = getComputedStyle(el).overflowY
      if ((overflowY === "auto" || overflowY === "scroll") && el.scrollHeight > el.clientHeight + 1) el.scrollTop = 0
    }
  })
}

const READ_GROUP = "Searched code, read 1 file, ran 1 command"
const EDIT_GROUP = "Edited 1 file, ran 1 command"

const SHOTS: Shot[] = [
  { name: "home", targets: (theme) => [...wiki("home")(theme), readme(theme)], path: () => "/" },
  { name: "session", targets: wiki("session"), path: sessionPath, prepare: async (page) => { await scrollToTop(page); await page.getByRole("button", { name: EDIT_GROUP }).click(); await page.getByRole("button", { name: "Edit src/invoice.ts" }).click(); await page.getByRole("button", { name: READ_GROUP }).evaluate((group) => { group.scrollIntoView({ block: "start" }) }) } },
  { name: "tool-calls", targets: wiki("tool-calls"), path: sessionPath, prepare: async (page) => { await scrollToTop(page); await page.getByRole("button", { name: READ_GROUP }).click() } },
  { name: "changes", targets: wiki("changes"), path: sessionPath, prepare: async (page) => { await page.getByRole("button", { name: "Changes", exact: true }).click() } },
  { name: "composer-mention", targets: wiki("composer-mention"), path: sessionPath, keepFocus: true, prepare: async (page) => { await page.getByRole("textbox", { name: "Chat input" }).click(); await page.keyboard.type("Ask @agent") } },
  { name: "plan-approval", targets: wiki("plan-approval"), path: (demo) => "/chat/" + (demo.chats.plan ?? "") },
  { name: "projects", targets: wiki("projects"), path: () => "/projects" },
  { name: "import-sessions", targets: wiki("import-sessions"), path: () => "/projects", keepFocus: true, prepare: async (page) => { await page.getByRole("button", { name: "Import Claude sessions" }).click() } },
  { name: "settings-providers", targets: wiki("settings-providers"), path: () => "/settings/providers" },
  { name: "settings-subagents", targets: wiki("settings-subagents"), path: () => "/settings/subagents", prepare: async (page) => { await page.getByText("reviewer", { exact: true }).click() } },
  { name: "generative-ui", targets: wiki("generative-ui"), path: (demo) => "/chat/" + (demo.chats[uuid(9)] ?? ""), viewport: { width: 1440, height: 2600 }, element: (page) => page.getByRole("region", { name: "FY2026 revenue report", exact: true }) },
]

async function settle(page: Page, keepFocus: boolean): Promise<void> {
  if (!keepFocus) await page.evaluate(() => { if (document.activeElement instanceof HTMLElement) document.activeElement.blur() })
  await page.evaluate(() => document.fonts.ready)
  await page.waitForLoadState("networkidle")
  await page.waitForTimeout(1_200)
  await page.mouse.move(0, 0)
}

async function capture(boot: KannaBoot, browser: Browser, demo: Demo, shot: Shot, theme: Theme): Promise<void> {
  const context = await browser.newContext({ viewport: shot.viewport ?? VIEWPORT, deviceScaleFactor: DEBUG_DIR ? 1 : 2, colorScheme: theme, locale: "en-US" })
  try {
    const page = await context.newPage()
    await page.goto(boot.baseUrl)
    await page.waitForSelector("[data-sidebar]", { state: "attached" })
    await page.goto(boot.baseUrl + shot.path(demo))
    await page.waitForSelector("[data-sidebar]", { state: "attached" })
    await settle(page, false)
    await shot.prepare?.(page)
    if (shot.prepare) await settle(page, shot.keepFocus ?? false)
    const element = shot.element?.(page)
    if (element) {
      await element.scrollIntoViewIfNeeded()
      await settle(page, false)
    }
    const targets = DEBUG_DIR ? [join(DEBUG_DIR, `${shot.name}-${theme}.png`)] : shot.targets(theme)
    for (const target of targets) {
      await mkdir(join(target, ".."), { recursive: true })
      await (element ?? page).screenshot({ path: target, animations: "disabled", caret: "hide" })
    }
  } finally {
    await context.close()
  }
}

const boot = await bootKanna({ agent: "fixture", seed })
const browser = await chromium.launch(process.env.KANNA_CHROMIUM ? { executablePath: process.env.KANNA_CHROMIUM } : {})
try {
  const demo = await stage(boot, browser)
  for (const shot of SHOTS) {
    if (ONLY && !ONLY.includes(shot.name)) continue
    for (const theme of DEBUG_DIR ? (["light"] as const) : THEMES) await capture(boot, browser, demo, shot, theme)
    console.log("captured " + shot.name)
  }
} finally {
  await browser.close()
  await boot.stop()
}
