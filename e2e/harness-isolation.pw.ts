import { test, expect, type Page } from "@playwright/test"
import { existsSync } from "node:fs"
import { mkdtemp, readdir, readFile, rm, writeFile } from "node:fs/promises"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { bootKanna, type BootKannaOptions, type KannaBoot } from "#e2e/boot.ts"
import { fixtureAgentLog, LEAK_PROBE } from "#e2e/fixture-agent/index.ts"
import { fixtureEgressLog } from "#e2e/fixture-network/index.ts"
import { fixtureSessions, seedWorkspace } from "#e2e/workspace-fixture.ts"
import { wsCommand } from "#e2e/ws-command.ts"

const PARENT_ENV = {
  ...process.env,
  ANTHROPIC_API_KEY: LEAK_PROBE,
  ANTHROPIC_BASE_URL: `https://${LEAK_PROBE}.invalid`,
  OPENAI_API_KEY: LEAK_PROBE,
  CLAUDE_EXECUTABLE: `/${LEAK_PROBE}/claude`,
  CLAUDE_CONFIG_DIR: `/${LEAK_PROBE}/claude-config`,
  CODEX_BINARY_PATH: `/${LEAK_PROBE}/codex`,
  KANNA_OTEL: LEAK_PROBE,
}

let boot: KannaBoot | undefined

test.afterEach(async () => {
  await boot?.stop()
  boot = undefined
})

async function homesInTmp(): Promise<string[]> {
  return (await readdir(tmpdir())).filter((name) => name.startsWith(`kanna-e2e-home-${String(process.pid)}-`))
}

async function sendPrompt(page: Page, running: KannaBoot, prompt: string): Promise<void> {
  await page.goto(running.baseUrl)
  await page.waitForSelector("[data-sidebar]", { state: "attached" })
  const [session] = fixtureSessions(0)
  const imported = JSON.parse(await wsCommand(page, `import-${prompt}`, { type: "sessions.importClaudeSession", sessionIds: [session?.id] }))
  const chatId: string | undefined = imported.result?.results?.[0]?.chatId
  if (!chatId) throw new Error(`import failed: ${JSON.stringify(imported)}`)
  await page.goto(`${running.baseUrl}/chat/${chatId}`)
  const input = page.getByRole("textbox", { name: "Session input" })
  await input.click()
  await input.fill(prompt)
  await page.keyboard.press("Enter")
}

test("a boot that names no agent runs the refusing stub instead of a real provider, and inherited credentials and overrides never reach it", async ({ page }) => {
  boot = await bootKanna({ seed: async (home) => { await seedWorkspace(home, 0) } }, PARENT_ENV)
  await sendPrompt(page, boot, "Probe the disabled provider")
  await expect.poll(async () => (await fixtureAgentLog(boot?.kannaHome ?? "")).filter((entry) => entry.command === "CLAUDE_EXECUTABLE").length).toBeGreaterThan(0)
  const log = await fixtureAgentLog(boot.kannaHome)
  expect(log.filter((entry) => entry.kind === "prompt")).toEqual([])
  expect(log.every((entry) => entry.kind === "refused" && entry.leaked?.length === 0)).toBe(true)
})

test("a restarted server keeps its home and stays fake-only: no agent option refuses, the fixture agent answers, and only the latest boot removes the home", async ({ page }) => {
  const first = await bootKanna({ seed: async (home) => { await seedWorkspace(home, 0) }, agent: "fixture" }, PARENT_ENV)
  const home = first.kannaHome
  const second = await first.restart()
  boot = second
  await first.stop()
  expect(existsSync(home)).toBe(true)
  await expect(first.restart()).rejects.toThrow("already stopped or restarted")
  await sendPrompt(page, second, "Probe after restart")
  await expect.poll(async () => (await fixtureAgentLog(home)).filter((entry) => entry.command === "CLAUDE_EXECUTABLE").length).toBeGreaterThan(0)
  expect((await fixtureAgentLog(home)).filter((entry) => entry.kind === "prompt")).toEqual([])
  const third = await second.restart({ agent: "fixture" })
  boot = third
  await sendPrompt(page, third, "Probe the fixture agent")
  await expect(page.getByText("Fixture agent reply: Probe the fixture agent")).toBeVisible()
  expect((await fixtureAgentLog(home)).flatMap((entry) => entry.leaked ?? [])).toEqual([])
  await third.stop()
  boot = undefined
  expect(existsSync(home)).toBe(false)
})

test("an attempt to override the agent, the environment or the server flags is refused before any home or server exists", async () => {
  const before = await homesInTmp()
  const attempts: Array<Record<string, object | string>> = [
    { env: () => ({ CLAUDE_EXECUTABLE: "/usr/local/bin/claude" }) },
    { agent: "real" },
    { args: ["--share"] },
    { args: ["--cloudflared", "token"] },
    { args: ["--password"] },
  ]
  for (const attempt of attempts) {
    const options: BootKannaOptions = { ...attempt }
    await expect(bootKanna(options)).rejects.toThrow("[e2e/boot]")
  }
  expect(await homesInTmp()).toEqual(before)
})

test("a caller's directory is never used as a home or removed, and a failed seed removes only the harness's own home", async () => {
  const callerDir = await mkdtemp(join(tmpdir(), "kanna-e2e-caller-owned-"))
  const sentinel = join(callerDir, "keep.txt")
  await writeFile(sentinel, "caller data")
  try {
    const legacy: BootKannaOptions = { ...{ reuseHome: callerDir } }
    await expect(bootKanna(legacy)).rejects.toThrow("does not accept reuseHome")
    const before = await homesInTmp()
    let seededHome = ""
    await expect(bootKanna({ seed: async (home) => { seededHome = home; throw new Error("seed failed on purpose") } })).rejects.toThrow("seed failed on purpose")
    expect(seededHome.startsWith(join(tmpdir(), "kanna-e2e-home-"))).toBe(true)
    expect(existsSync(seededHome)).toBe(false)
    expect(await homesInTmp()).toEqual(before)
    expect(await readFile(sentinel, "utf8")).toBe("caller data")
  } finally {
    await rm(callerDir, { recursive: true, force: true })
  }
})

test("a first run stays on Home, its changelog is read from the local release fixture, and every other outbound request from the server and the browser is blocked", async ({ page }) => {
  boot = await bootKanna({ seed: async (home) => { await seedWorkspace(home, 0) } })
  const running = boot
  await page.goto(running.baseUrl)
  await page.waitForSelector("[data-sidebar]", { state: "attached" })
  await expect(page).toHaveURL(`${running.baseUrl}/`)
  await page.goto(`${running.baseUrl}/settings/changelog`)
  await expect(page.getByText("Fixture note: the rail groups sessions by project.")).toBeVisible()
  await expect(page.getByText("Draft that must stay hidden.")).toHaveCount(0)
  const origins = () => new Set(fixtureEgressLog(running.egressLog).filter((entry) => entry.outcome === "blocked").map((entry) => new URL(entry.url).origin))
  await expect.poll(() => [...origins()].sort()).toEqual(expect.arrayContaining(["https://kanna.sh", "https://registry.npmjs.org"]))
  expect(new Set(fixtureEgressLog(running.egressLog).filter((entry) => entry.outcome === "served").map((entry) => entry.url))).toEqual(new Set(["https://api.github.com/repos/cuongtranba/kanna/releases"]))
  const browserFetch = await page.evaluate(async () => {
    try {
      await fetch("https://example.com/", { mode: "no-cors" })
      return "reached"
    } catch {
      return "blocked"
    }
  })
  expect(browserFetch).toBe("blocked")
})
