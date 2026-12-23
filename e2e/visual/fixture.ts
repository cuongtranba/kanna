import { execFileSync, spawn } from "node:child_process"
import { mkdir, mkdtemp, rename, rm, writeFile } from "node:fs/promises"
import { tmpdir } from "node:os"
import { basename, delimiter, dirname, join } from "node:path"
import { chromium, type Page } from "playwright"
import { kannaCliInvocation } from "#e2e/boot.ts"
import { type FixtureScenario, writeFixtureScenarios } from "#e2e/fixture-agent/index.ts"
import { FIXTURE_CLOCK, VISUAL_LOCALE, VISUAL_PORT, type VisualFixture } from "#e2e/visual/matrix.ts"

const HOME_PREFIX = "kanna-visual-home-"
const CLOCK_SHIM = join(import.meta.dirname, "server-clock.mjs")
const FIXTURE_CLAUDE = join(import.meta.dirname, "..", "fixture-agent", "claude.ts")
const FIXTURE_CODEX_BIN = join(import.meta.dirname, "..", "fixture-agent", "codex-bin")
const PROJECTS = ["Kanna", "Eschaton", "mcp-anything", "Rallium"]
const OPEN_ORDER = [3, 2, 1, 0]
const CREATE_ORDER = [1, 0, 2, 3]
const MINUTE = 60_000
const SECOND = 1000
const CHANGE_OWNERS: Array<[string, string, string, string, string | null]> = [
  ["Unify the session sidebar", "unify-session-sidebar", "Sidebar.tsx", "groupByProject(sessions)", "sortByActivity(sessions)"],
  ["Review MCP event delivery", "review-mcp-event-delivery", "events.ts", "emit(event)", null],
  ["Refine the command palette", "refine-command-palette", "Search.tsx", "label", "labelWithKey"],
]
const REFINE: [string, string, FixtureScenario, number] = ["Refine the command palette", "Include shortcuts in search results.", { reply: "Keyboard hints now appear beside each command." }, 180]
const CODEX_COMPLETED: [string, number, string, FixtureScenario, number] = ["Validate assembly contacts", 1, "Check contacts before committing an assembly.", { reply: "The validation suite passed for all six assembly fixtures." }, 60]
const CODEX_TITLES = new Set(["Build the origami renderer", "Add locale detection", CODEX_COMPLETED[0]])
const LIVE: Array<[string, number, FixtureScenario, string]> = [
  ["Add locale detection", 3, { hold: "I added both locales and started checking the fallback language." }, "Support Vietnamese and English."],
  ["Browser accessibility snapshots", 2, { plan: "The compact snapshot keeps accessible names and roles. Should I use it as the default?" }, "Reduce the size of browser snapshots."],
  ["Build the origami renderer", 1, { hold: "The mesh is ready. I’m checking the fold angles against the reference geometry." }, "Preview the new crease geometry."],
  ["Unify the session sidebar", 0, { plan: "I grouped sessions by recent activity. Each row keeps its project label, and pinned sessions stay at the top. Should I apply this layout?" }, "Show every session in one list and keep the project visible."],
]
const REVIEW: [string, string, FixtureScenario] = ["Review MCP event delivery", "Check duplicate events after reconnecting.", { reply: "The reconnect test passed. Replayed events are now deduplicated by ID.", edit: { file: "events.ts", before: "emit(event)", after: "emitOnce(event.id, event)" } }]
const CRON_JOBS: Array<[string, string]> = [["Daily PR review", "0 9 * * *"], ["Weekly release notes", "0 9 * * 5"]]
const LIVE_MINUTES_AGO: Record<string, number> = { "Add locale detection": 18, "Browser accessibility snapshots": 12, "Build the origami renderer": 5, "Unify the session sidebar": 2 }
const REVIEW_MINUTES_AGO = 32
const serverClockFor = (minutesAgo: number) => FIXTURE_CLOCK - minutesAgo * MINUTE - 10_000
const worktreeOf = (home: string, title: string) => {
  const branch = CHANGE_OWNERS.find(([owner]) => owner === title)?.[1]
  return branch === undefined ? null : join(home, "worktrees", branch)
}
const bindingOf = (home: string, projectId: string, title: string) => {
  const worktreePath = worktreeOf(home, title)
  return worktreePath === null ? {} : { stackBindings: [{ projectId, worktreePath, role: "primary" }] }
}

export interface RunningFixture {
  fixture: VisualFixture
  stop(): Promise<void>
}

function git(cwd: string, args: string[]) {
  execFileSync("git", args, { cwd, stdio: "ignore", env: { PATH: process.env.PATH ?? "", HOME: cwd, GIT_TERMINAL_PROMPT: "0", GIT_CONFIG_GLOBAL: "/dev/null", GIT_CONFIG_NOSYSTEM: "1", GIT_AUTHOR_NAME: "Fixture", GIT_AUTHOR_EMAIL: "fixture@example.invalid", GIT_COMMITTER_NAME: "Fixture", GIT_COMMITTER_EMAIL: "fixture@example.invalid" } })
}

function groupAlive(pid: number): boolean {
  try {
    process.kill(-pid, 0)
    return true
  } catch {
    return false
  }
}

async function until(check: () => Promise<boolean>, timeoutMs: number, what: string): Promise<void> {
  const deadline = Date.now() + timeoutMs
  while (!(await check())) {
    if (Date.now() > deadline) throw new Error("timed out waiting for " + what)
    await new Promise((resolve) => setTimeout(resolve, 100))
  }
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

async function seedFiles(home: string): Promise<void> {
  for (const name of PROJECTS) await mkdir(join(home, "projects", name), { recursive: true })
  const repo = join(home, "projects", "Kanna")
  for (const [, , path, before] of CHANGE_OWNERS) await writeFile(join(repo, path), before + "\n")
  git(repo, ["init", "-q", "-b", "main"])
  git(repo, ["add", "."])
  git(repo, ["commit", "-q", "-m", "fixture: initial"])
  for (const [title, branch, path, , after] of CHANGE_OWNERS) {
    const worktree = worktreeOf(home, title) ?? ""
    await mkdir(dirname(worktree), { recursive: true })
    git(repo, ["worktree", "add", "-q", "-b", branch, worktree])
    if (after !== null) await writeFile(join(worktree, path), after + "\n")
  }
}

async function seedThroughApp(baseUrl: string, home: string, freezeServerClock: (at: number) => Promise<void>): Promise<VisualFixture> {
  const browser = await chromium.launch({ headless: true })
  const chats: Record<string, string> = {}
  const projects: Record<string, string> = {}
  try {
    const page = await browser.newPage({ ...VISUAL_LOCALE })
    await page.goto(baseUrl)
    await page.waitForSelector("[data-sidebar]", { state: "attached" })
    for (const p of OPEN_ORDER) {
      const name = PROJECTS[p] ?? ""
      projects[name] = String((await command(page, "open-" + name, { type: "project.open", localPath: join(home, "projects", name) })).projectId ?? "")
    }
    const [refineTitle, refineQ, refineScenario, refineMinutesAgo] = REFINE
    await freezeServerClock(serverClockFor(refineMinutesAgo))
    const refineId = String((await command(page, "create-" + refineTitle, { type: "chat.create", projectId: projects.Kanna ?? "", ...bindingOf(home, projects.Kanna ?? "", refineTitle) })).chatId ?? "")
    await command(page, "rename-" + refineTitle, { type: "chat.rename", chatId: refineId, title: refineTitle })
    chats[refineTitle] = refineId
    await page.goto(baseUrl + "/chat/" + refineId)
    await page.getByRole("textbox", { name: "Chat input" }).click()
    await page.keyboard.type(refineQ)
    await page.keyboard.press("Enter")
    await page.getByText(refineScenario.reply ?? "", { exact: true }).first().waitFor({ state: "attached", timeout: 30_000 })
    await page.locator("[data-turn-outcome='completed']").last().waitFor({ state: "visible", timeout: 30_000 })
    await until(async () => (await page.locator("[aria-label='Claude session idle']").count()) === 0, 15_000, "the Refine session to close")
    await freezeServerClock(serverClockFor(CODEX_COMPLETED[4] + 5))
    const validateChat = String((await command(page, "create-" + CODEX_COMPLETED[0], { type: "chat.create", projectId: projects[PROJECTS[CODEX_COMPLETED[1]] ?? ""] ?? "" })).chatId ?? "")
    await command(page, "rename-" + CODEX_COMPLETED[0], { type: "chat.rename", chatId: validateChat, title: CODEX_COMPLETED[0] })
    chats[CODEX_COMPLETED[0]] = validateChat
    for (const [order, index] of CREATE_ORDER.entries()) {
      const [title, p] = LIVE[index] ?? ["", 0]
      const projectId = projects[PROJECTS[p] ?? ""] ?? ""
      await freezeServerClock(serverClockFor(CODEX_COMPLETED[4] + 5) + (order + 1) * SECOND)
      const chatId = String((await command(page, "create-" + title, { type: "chat.create", projectId, ...bindingOf(home, projectId, title) })).chatId ?? "")
      await command(page, "rename-" + title, { type: "chat.rename", chatId, title })
      chats[title] = chatId
    }
    const cronChat = chats[LIVE[1]?.[0] ?? ""] ?? ""
    await page.goto(baseUrl + "/chat/" + cronChat)
    await page.getByRole("textbox", { name: "Chat input" }).waitFor({ state: "visible" })
    for (const [instruction, schedule] of CRON_JOBS) await command(page, "arm-" + instruction, { type: "chat.send", chatId: cronChat, content: "/cron " + instruction + " inline " + schedule, provider: "claude" })
    await until(async () => (await page.getByText("Fixture agent reply:").count()) >= CRON_JOBS.length, 30_000, "cron replies").catch(() => undefined)
    await page.goto(baseUrl + "/cron")
    const weekly = page.getByRole("button", { name: /^Pause cron job / }).filter({ visible: true }).nth(1)
    await weekly.waitFor({ state: "visible", timeout: 15_000 })
    await weekly.click()
    await until(async () => (await page.getByRole("button", { name: /^Resume cron job / }).filter({ visible: true }).count()) === 1, 15_000, "paused cron job")
    await freezeServerClock(serverClockFor(CODEX_COMPLETED[4]))
    const [validateTitle, , validateQ, validateScenario] = CODEX_COMPLETED
    const validateId = chats[validateTitle] ?? ""
    await page.goto(baseUrl + "/chat/" + validateId)
    await command(page, "send-" + validateTitle, { type: "chat.send", chatId: validateId, content: validateQ, provider: "codex" })
    await page.getByText(validateScenario.reply ?? "", { exact: true }).first().waitFor({ state: "attached", timeout: 30_000 })
    await page.locator("[data-turn-outcome='completed']").last().waitFor({ state: "visible", timeout: 30_000 })
    await freezeServerClock(serverClockFor(REVIEW_MINUTES_AGO))
    const reviewId = String((await command(page, "create-" + REVIEW[0], { type: "chat.create", projectId: projects.Kanna ?? "", ...bindingOf(home, projects.Kanna ?? "", REVIEW[0]) })).chatId ?? "")
    await command(page, "rename-" + REVIEW[0], { type: "chat.rename", chatId: reviewId, title: REVIEW[0] })
    chats[REVIEW[0]] = reviewId
    await page.goto(baseUrl + "/chat/" + reviewId)
    await page.getByRole("textbox", { name: "Chat input" }).click()
    await page.keyboard.type(REVIEW[1])
    await page.keyboard.press("Enter")
    const outcome = page.locator("[data-turn-outcome='completed']").last()
    await outcome.waitFor({ state: "visible", timeout: 30_000 })
    await outcome.getByRole("button", { name: "View changes" }).waitFor({ state: "visible" })
    for (const [title, , scenario, q] of LIVE) {
      await freezeServerClock(serverClockFor(LIVE_MINUTES_AGO[title] ?? 0))
      await page.goto(baseUrl + "/chat/" + (chats[title] ?? ""))
      if (CODEX_TITLES.has(title)) await command(page, "send-" + title, { type: "chat.send", chatId: chats[title], content: q, provider: "codex" })
      else {
        await page.getByRole("textbox", { name: "Chat input" }).click()
        await page.keyboard.type(q)
        await page.keyboard.press("Enter")
      }
      if (scenario.plan !== undefined) await page.getByRole("button", { name: "Approve", exact: true }).first().waitFor({ state: "attached", timeout: 30_000 })
      else await page.getByText(scenario.hold ?? "", { exact: true }).first().waitFor({ state: "attached", timeout: 30_000 })
    }
    for (const title of ["Build the origami renderer", "Unify the session sidebar"]) await command(page, "pin-" + title, { type: "chat.setPin", chatId: chats[title], pinned: true })
    await freezeServerClock(FIXTURE_CLOCK)
    await until(async () => (await page.locator("[aria-label='Claude session idle']").count()) === 0, 15_000, "idle fixture sessions to close")
  } finally {
    await browser.close()
  }
  return { baseUrl, chats, projects }
}

export async function startVisualFixture(): Promise<RunningFixture> {
  const kannaHome = await mkdtemp(join(tmpdir(), HOME_PREFIX))
  const clockFile = join(kannaHome, "server-clock-shift")
  const writeClock = async (text: string) => {
    await writeFile(clockFile + ".next", text)
    await rename(clockFile + ".next", clockFile)
    await new Promise((resolve) => setTimeout(resolve, 200))
  }
  const setServerClock = async (at: number) => { await writeClock(String(at - Date.now())) }
  const freezeServerClock = async (at: number) => { await writeClock("freeze:" + String(at)) }
  const removeHome = async () => {
    if (dirname(kannaHome) !== tmpdir() || !basename(kannaHome).startsWith(HOME_PREFIX)) throw new Error("refusing to remove " + kannaHome)
    await rm(kannaHome, { recursive: true, force: true })
  }
  await seedFiles(kannaHome)
  await setServerClock(serverClockFor(REFINE[3] + 5))
  await writeFixtureScenarios(kannaHome, Object.fromEntries([...LIVE.map(([, , scenario, q]) => [q, scenario] as const), [REVIEW[1], REVIEW[2]] as const, [REFINE[1], REFINE[2]] as const, [CODEX_COMPLETED[2], CODEX_COMPLETED[3]] as const]))
  const invocation = kannaCliInvocation(kannaHome, ["--port", String(VISUAL_PORT), "--no-open", "--strict-port"])
  const child = spawn(invocation.command, ["--preload", CLOCK_SHIM, ...invocation.args], {
    cwd: invocation.cwd,
    env: { ...invocation.env, PATH: [FIXTURE_CODEX_BIN, invocation.env.PATH].join(delimiter), CLAUDE_EXECUTABLE: FIXTURE_CLAUDE, KANNA_VISUAL_CLOCK_FILE: clockFile, KANNA_CLAUDE_SESSION_SWEEP_INTERVAL_MS: "200" },
    stdio: ["ignore", "pipe", "pipe"],
    detached: true,
  })
  let output = ""
  child.stdout?.on("data", (chunk: Buffer) => { output = (output + chunk.toString()).slice(-4000) })
  child.stderr?.on("data", (chunk: Buffer) => { output = (output + chunk.toString()).slice(-4000) })
  const stop = async () => {
    const pid = child.pid
    if (pid !== undefined && groupAlive(pid)) {
      process.kill(-pid, "SIGTERM")
      const deadline = Date.now() + 5_000
      while (Date.now() < deadline && groupAlive(pid)) await new Promise((resolve) => setTimeout(resolve, 100))
      if (groupAlive(pid)) process.kill(-pid, "SIGKILL")
    }
    await removeHome()
  }
  const baseUrl = "http://localhost:" + String(VISUAL_PORT)
  try {
    await until(async () => await fetch(baseUrl + "/health").then((r) => r.ok, () => false) || child.exitCode !== null, 60_000, "the fixture server")
    if (child.exitCode !== null) throw new Error("the fixture server exited\n" + output)
    return { fixture: await seedThroughApp(baseUrl, kannaHome, freezeServerClock), stop }
  } catch (error) {
    await stop()
    throw error
  }
}
