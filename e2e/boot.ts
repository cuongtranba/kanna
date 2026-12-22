import { spawn, type ChildProcess } from "node:child_process"
import { constants, existsSync } from "node:fs"
import { access, mkdtemp, realpath, rm } from "node:fs/promises"
import { createConnection, createServer } from "node:net"
import { tmpdir } from "node:os"
import { basename, delimiter, dirname, join, sep } from "node:path"
import { setTimeout as sleep } from "node:timers/promises"
import { fileURLToPath } from "node:url"

const READY_TIMEOUT_MS = 60_000
const READY_POLL_INTERVAL_MS = 250
const KILL_GRACE_MS = 5_000
const KILL_HARD_TIMEOUT_MS = 10_000
const OUTPUT_TAIL_MAX_LINES = 200

const repoRoot = join(dirname(fileURLToPath(import.meta.url)), "..")
const distClientDir = join(repoRoot, "dist", "client")
const fixtureAgentDir = join(repoRoot, "e2e", "fixture-agent")
const fixtureClaude = join(fixtureAgentDir, "claude.ts")
const refusingAgent = join(fixtureAgentDir, "refuse.ts")
const refusingBinDir = join(fixtureAgentDir, "bin")
const REFUSED_PATH_COMMANDS = ["claude", "codex", "agy", "gh"] as const
const AGENT_LOG_NAME = "fixture-agent.log"
const EGRESS_LOG_NAME = "egress.log"
const fixtureNetworkDir = join(repoRoot, "e2e", "fixture-network")
const egressGuard = join(fixtureNetworkDir, "egress-guard.ts")
const releaseFeed = join(fixtureNetworkDir, "release-feed.json")
const DEAD_PROXY = "http://127.0.0.1:9"
const PROXY_BYPASS = "localhost,127.0.0.1,::1"
const HOME_PREFIX = "kanna-e2e-home-"
const INHERITED_ENV_KEYS = ["PATH", "TMPDIR", "LANG", "LC_ALL", "LC_CTYPE", "TZ", "TERM", "SHELL"] as const
const BOOT_OPTION_KEYS: ReadonlySet<string> = new Set(["seed", "agent", "args"])
const AGENT_MODES: ReadonlySet<string> = new Set(["fixture", "disabled"])
const SERVER_ARGS_WITH_VALUE: ReadonlySet<string> = new Set(["--password"])

export type AgentMode = "fixture" | "disabled"

export interface BootKannaOptions {
  seed?: (kannaHome: string) => Promise<void>
  agent?: AgentMode
  args?: readonly string[]
}

export interface KannaBoot {
  baseUrl: string
  kannaHome: string
  agentLog: string
  egressLog: string
  stop: () => Promise<void>
  restart: (options?: BootKannaOptions) => Promise<KannaBoot>
}

interface HomeLease {
  path: string
  port: number
  holder: object | null
}

class OutputTail {
  private lines: string[] = []

  append(chunk: Buffer | string): void {
    this.lines.push(...chunk.toString().split("\n"))
    if (this.lines.length > OUTPUT_TAIL_MAX_LINES) {
      this.lines = this.lines.slice(-OUTPUT_TAIL_MAX_LINES)
    }
  }

  toString(): string {
    return this.lines.join("\n")
  }
}

async function waitForLocalUrl(url: string, deadline: number): Promise<void> {
  while (Date.now() < deadline) {
    try {
      const response = await fetch(url)
      if (response.ok) {
        return
      }
    } catch {
    }

    await sleep(READY_POLL_INTERVAL_MS)
  }

  throw new Error(`Timed out waiting for ${url}`)
}

function waitForChildExit(child: ChildProcess): Promise<never> {
  return new Promise((_resolve, reject) => {
    child.once("exit", (code, signal) => {
      reject(new Error(`the e2e server exited before readiness (code=${String(code)}, signal=${String(signal)})`))
    })
  })
}

function isPortOccupied(port: number): Promise<boolean> {
  return new Promise((resolve) => {
    const socket = createConnection({ port, host: "127.0.0.1" })

    const finish = (occupied: boolean) => {
      socket.removeAllListeners()
      socket.destroy()
      resolve(occupied)
    }

    socket.once("connect", () => finish(true))
    socket.once("error", () => finish(false))
  })
}

async function claimFreePort(): Promise<number> {
  const probe = createServer()
  await new Promise<void>((resolve, reject) => {
    probe.once("error", reject)
    probe.listen(0, resolve)
  })
  const address = probe.address()
  await new Promise((resolve) => probe.close(resolve))
  if (address === null || typeof address === "string") throw new Error("[e2e/boot] the OS gave no TCP port")
  return address.port
}

async function assertPortFree(port: number): Promise<void> {
  if (await isPortOccupied(port)) {
    throw new Error(
      `Port ${String(port)} is already in use — refusing to start the e2e harness against it. ` +
        "Free the port (or stop whatever is bound to it) and retry.",
    )
  }
}

function processGroupExists(pgid: number): boolean {
  try {
    process.kill(-pgid, 0)
    return true
  } catch {
    return false
  }
}

async function killChildTree(child: ChildProcess): Promise<void> {
  const pgid = child.pid
  if (pgid === undefined || !processGroupExists(pgid)) {
    return
  }

  process.kill(-pgid, "SIGTERM")

  const softDeadline = Date.now() + KILL_GRACE_MS
  while (Date.now() < softDeadline && processGroupExists(pgid)) {
    await sleep(100)
  }

  if (!processGroupExists(pgid)) {
    return
  }

  process.kill(-pgid, "SIGKILL")

  const hardDeadline = Date.now() + KILL_HARD_TIMEOUT_MS
  while (Date.now() < hardDeadline && processGroupExists(pgid)) {
    await sleep(100)
  }

  if (processGroupExists(pgid)) {
    console.warn(
      `[e2e/boot] process group ${String(pgid)} is still alive ${String(KILL_HARD_TIMEOUT_MS)}ms after SIGKILL; ` +
        "giving up on cleanup and moving on. This is a diagnostic, not a crash — investigate if it recurs.",
    )
  }
}

const ownedHomes = new Set<string>()

async function createOwnedHome(): Promise<string> {
  const home = await mkdtemp(join(tmpdir(), HOME_PREFIX))
  ownedHomes.add(home)
  return home
}

async function removeOwnedHome(home: string): Promise<void> {
  if (!ownedHomes.has(home) || dirname(home) !== tmpdir() || !basename(home).startsWith(HOME_PREFIX)) {
    throw new Error(`[e2e/boot] refusing to remove ${home}: this harness did not create it`)
  }
  ownedHomes.delete(home)
  await rm(home, { recursive: true, force: true })
}

function assertBootOptions(options: BootKannaOptions): void {
  const rejected = Object.keys(options).filter((key) => !BOOT_OPTION_KEYS.has(key))
  if (rejected.length > 0) {
    throw new Error(
      `[e2e/boot] bootKanna does not accept ${rejected.join(", ")}. Every boot runs in a home the harness creates and owns, ` +
        "with the fixture agent or with providers disabled; use boot.restart() to boot again on the same home.",
    )
  }
  if (options.agent !== undefined && !AGENT_MODES.has(options.agent)) {
    throw new Error(`[e2e/boot] agent must be "fixture" or "disabled", got ${String(options.agent)}`)
  }
  const args = options.args ?? []
  for (let index = 0; index < args.length; index += 2) {
    const flag = args[index]
    if (flag === undefined || !SERVER_ARGS_WITH_VALUE.has(flag) || args[index + 1] === undefined) {
      throw new Error(`[e2e/boot] the harness only passes ${[...SERVER_ARGS_WITH_VALUE].join(", ")} with a value to the server, got ${String(flag)}`)
    }
  }
}

async function assertFixtureExecutable(path: string): Promise<void> {
  try {
    await access(path, constants.X_OK)
    const resolved = await realpath(path)
    const root = await realpath(fixtureAgentDir)
    if (!resolved.startsWith(root + sep)) throw new Error(`resolves outside ${root}`)
  } catch (error) {
    const reason = error instanceof Error ? error.message : String(error)
    throw new Error(`[e2e/boot] refusing to start: fixture executable ${path} is missing or invalid (${reason})`)
  }
}

async function assertAgentFixtures(): Promise<void> {
  await Promise.all([fixtureClaude, refusingAgent, ...REFUSED_PATH_COMMANDS.map((command) => join(refusingBinDir, command))].map(assertFixtureExecutable))
}

function cliArgs(args: readonly string[]): string[] {
  return ["--preload", egressGuard, "./src/server/cli.ts", ...args]
}

export interface KannaCliInvocation {
  command: string
  args: string[]
  cwd: string
  env: Record<string, string>
}

export function kannaCliInvocation(kannaHome: string, args: readonly string[], parentEnv: NodeJS.ProcessEnv = process.env): KannaCliInvocation {
  return { command: "bun", args: cliArgs(args), cwd: repoRoot, env: childEnv(kannaHome, "disabled", parentEnv) }
}

function childEnv(kannaHome: string, agent: AgentMode, parentEnv: NodeJS.ProcessEnv): Record<string, string> {
  const env: Record<string, string> = {}
  for (const key of INHERITED_ENV_KEYS) {
    const value = parentEnv[key]
    if (value !== undefined) env[key] = value
  }
  return {
    ...env,
    PATH: [refusingBinDir, parentEnv.PATH ?? ""].join(delimiter),
    HOME: kannaHome,
    KANNA_DISABLE_SELF_UPDATE: "1",
    GIT_TERMINAL_PROMPT: "0",
    CLAUDE_EXECUTABLE: agent === "fixture" ? fixtureClaude : refusingAgent,
    KANNA_FIXTURE_AGENT_LOG: join(kannaHome, AGENT_LOG_NAME),
    KANNA_E2E_EGRESS_LOG: join(kannaHome, EGRESS_LOG_NAME),
    KANNA_E2E_RELEASE_FEED: releaseFeed,
    HTTP_PROXY: DEAD_PROXY,
    HTTPS_PROXY: DEAD_PROXY,
    http_proxy: DEAD_PROXY,
    https_proxy: DEAD_PROXY,
    NO_PROXY: PROXY_BYPASS,
    no_proxy: PROXY_BYPASS,
  }
}

export async function bootKanna(options: BootKannaOptions = {}, parentEnv: NodeJS.ProcessEnv = process.env): Promise<KannaBoot> {
  assertBootOptions(options)
  if (!existsSync(distClientDir)) {
    throw new Error(
      `${distClientDir} does not exist — the e2e harness boots the PRODUCTION server, which requires a ` +
        "built client. Run `bun run build` first (the `test:e2e` script does this automatically).",
    )
  }
  await assertAgentFixtures()
  return await startServer({ path: await createOwnedHome(), port: await claimFreePort(), holder: null }, options, parentEnv)
}

async function startServer(lease: HomeLease, options: BootKannaOptions, parentEnv: NodeJS.ProcessEnv): Promise<KannaBoot> {
  const token = {}
  lease.holder = token
  const kannaHome = lease.path

  const release = async () => {
    if (lease.holder !== token) return
    lease.holder = null
    await removeOwnedHome(kannaHome)
  }

  if (options.seed) {
    try {
      await options.seed(kannaHome)
    } catch (error) {
      await release()
      throw error
    }
  }

  const outputTail = new OutputTail()

  const child = spawn(
    "bun",
    cliArgs(["--port", String(lease.port), "--no-open", "--strict-port", ...(options.args ?? [])]),
    {
      cwd: repoRoot,
      env: childEnv(kannaHome, options.agent ?? "disabled", parentEnv),
      stdio: ["ignore", "pipe", "pipe"],
      detached: true,
    },
  )

  child.once("error", (error) => outputTail.append(`${String(error)}\n`))

  child.stdout?.on("data", (chunk: Buffer) => outputTail.append(chunk))
  child.stderr?.on("data", (chunk: Buffer) => outputTail.append(chunk))

  const baseUrl = `http://localhost:${String(lease.port)}`
  const healthUrl = `${baseUrl}/health`

  const stop = async () => {
    await killChildTree(child)
    await release()
  }

  const restart = async (next: BootKannaOptions = {}) => {
    assertBootOptions(next)
    if (lease.holder !== token) throw new Error("[e2e/boot] this boot was already stopped or restarted")
    await killChildTree(child)
    try {
      await assertAgentFixtures()
      await assertPortFree(lease.port)
    } catch (error) {
      await release()
      throw error
    }
    return await startServer(lease, next, parentEnv)
  }

  try {
    const deadline = Date.now() + READY_TIMEOUT_MS
    await Promise.race([waitForLocalUrl(healthUrl, deadline), waitForChildExit(child)])
  } catch (error) {
    await stop()
    const reason = error instanceof Error ? error.message : String(error)
    throw new Error(
      `${reason}\n--- bun run start output (last ${String(OUTPUT_TAIL_MAX_LINES)} lines) ---\n${outputTail.toString()}`,
    )
  }

  return { baseUrl, kannaHome, agentLog: join(kannaHome, AGENT_LOG_NAME), egressLog: join(kannaHome, EGRESS_LOG_NAME), stop, restart }
}
