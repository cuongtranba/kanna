import { deepEqual, equal, match } from "node:assert/strict"
import { existsSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs"
import { createServer } from "node:net"
import { tmpdir } from "node:os"
import { delimiter, dirname, join, resolve } from "node:path"
import { toError } from "#shared/errors.ts"
import pkg from "#package.json"
import { hostPlatform } from "#scripts/npm-packages.ts"
import { serveBuiltPackages } from "#scripts/npm-registry-fixture.ts"

const READY_TIMEOUT_MS = 60_000
const POLL_MS = 100

const platform = hostPlatform(process)
const root = mkdtempSync(join(tmpdir(), "kanna-server-verify-"))
const home = join(root, "home")
const settingsFile = join(home, ".kanna", "data", "settings.json")
const pluginSource = resolve("src/server/__fixtures__/plugins/hello")

const INSTALLERS = { bun: [process.execPath, "install"], npm: ["npm", "install", "--no-audit", "--no-fund"] } as const

type Installer = keyof typeof INSTALLERS

function launcherOf(installer: Installer): string {
  return join(root, installer, "node_modules", ".bin", "kanna")
}

const launcher = launcherOf("bun")

const env = {
  HOME: home,
  PATH: [dirname(launcher), "/usr/bin", "/bin", "/usr/sbin", "/sbin"].join(delimiter),
  KANNA_DISABLE_SELF_UPDATE: "1",
  KANNA_OTEL: "disabled",
}

async function install(installer: Installer, npmrc: string): Promise<void> {
  const project = join(root, installer)
  mkdirSync(project, { recursive: true })
  writeFileSync(join(project, ".npmrc"), npmrc)
  writeFileSync(join(project, "package.json"), JSON.stringify({ private: true, dependencies: { [pkg.name]: pkg.version } }))
  const child = Bun.spawn([...INSTALLERS[installer]], { cwd: project, stdin: "ignore", stdout: "inherit", stderr: "inherit" })
  equal(await child.exited, 0)
}

async function freePort(): Promise<number> {
  const server = createServer()
  await new Promise<void>((done) => server.listen(0, "127.0.0.1", done))
  const address = server.address()
  await new Promise((done) => server.close(done))
  if (address === null || typeof address === "string") throw new Error("no free port")
  return address.port
}

async function run(command: string, args: readonly string[]): Promise<{ readonly code: number; readonly output: string }> {
  const child = Bun.spawn([command, ...args], { cwd: root, env, stdin: "ignore", stdout: "pipe", stderr: "pipe" })
  const [stdout, stderr, code] = await Promise.all([new Response(child.stdout).text(), new Response(child.stderr).text(), child.exited])
  return { code, output: `${stdout}${stderr}`.trim() }
}

async function waitUntilHealthy(url: string): Promise<void> {
  for (const deadline = Date.now() + READY_TIMEOUT_MS; Date.now() < deadline; await Bun.sleep(POLL_MS)) {
    const response = await fetch(`${url}/health`).catch(() => null)
    if (response?.ok) return
  }
  throw new Error(`the server was not healthy at ${url} within ${READY_TIMEOUT_MS} ms`)
}

async function withServer(drive: (url: string) => Promise<void>): Promise<void> {
  const port = await freePort()
  const child = Bun.spawn([launcher, "--port", String(port), "--strict-port", "--no-open"], { cwd: root, env, stdin: "ignore", stdout: "inherit", stderr: "inherit" })
  try {
    await waitUntilHealthy(`http://127.0.0.1:${port}`)
    await drive(`http://127.0.0.1:${port}`)
  } finally {
    child.kill("SIGTERM")
  }
  equal(await child.exited, 0)
}

async function verifyInstall(installer: Installer, npmrc: string): Promise<void> {
  await install(installer, npmrc)
  deepEqual(await run(launcherOf(installer), ["--version"]), { code: 0, output: pkg.version })
  equal(existsSync(join(root, installer, "node_modules", "@anthropic-ai", `claude-agent-sdk-${platform}`, "claude")), true)
}

async function verifyClient(url: string): Promise<void> {
  const page = await (await fetch(url)).text()
  const entry = /\/assets\/index-[^"]+\.js/.exec(page)?.[0] ?? ""
  const script = await fetch(`${url}${entry}`)
  equal(script.status, 200)
  match(script.headers.get("content-type") ?? "", /javascript/)
  equal((await fetch(`${url}/assets/does-not-exist.js`)).status, 404)
}

async function installPlugin(): Promise<void> {
  mkdirSync(dirname(settingsFile), { recursive: true })
  writeFileSync(settingsFile, JSON.stringify({ plugins: { enabled: true } }))
  deepEqual(await run(launcher, ["plugin", "install", pluginSource]), { code: 0, output: "installed hello" })
  const settings = await Bun.file(settingsFile).json()
  writeFileSync(settingsFile, JSON.stringify({ ...settings, installedPlugins: [{ id: "hello", sourceDir: pluginSource, enabled: true }] }))
}

async function callPlugin(url: string): Promise<void> {
  const call = () =>
    fetch(`${url}/api/plugins/hello/rpc`, { method: "POST", body: JSON.stringify({ method: "greeting.create", params: { name: "Kanna" } }) })
      .then((response) => response.text())
  const greeting = JSON.stringify({ ok: true, output: { message: "Hello, Kanna" } })
  let answer = await call()
  for (const deadline = Date.now() + READY_TIMEOUT_MS; answer !== greeting && Date.now() < deadline; answer = await call()) await Bun.sleep(POLL_MS)
  equal(answer, greeting)
}

let failures = 0
async function check(name: string, verify: () => Promise<void>): Promise<void> {
  try {
    await verify()
    process.stdout.write(`ok    ${name}\n`)
  } catch (error) {
    failures += 1
    process.stdout.write(`FAIL  ${name}\n${toError(error).stack ?? ""}\n`)
  }
}

mkdirSync(home, { recursive: true })
const registry = serveBuiltPackages()
try {
  await check("bun installs the launcher, this platform's executable and claude", () => verifyInstall("bun", registry.npmrc))
  await check("npm installs the launcher, this platform's executable and claude", () => verifyInstall("npm", registry.npmrc))
  await check("the server serves its embedded client and stops cleanly", () => withServer(verifyClient))
  await check("a plugin compiles, runs and answers without Bun on PATH", () => installPlugin().then(() => withServer(callPlugin)))
} finally {
  await registry.stop()
  rmSync(root, { recursive: true, force: true })
}
process.exit(failures === 0 ? 0 : 1)
