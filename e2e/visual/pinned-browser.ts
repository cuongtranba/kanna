import { execFileSync } from "node:child_process"
import { readFileSync } from "node:fs"
import { createRequire } from "node:module"
import { dirname } from "node:path"
import { setTimeout as sleep } from "node:timers/promises"
import { parseJsonObject, stringField } from "#shared/json.ts"

const ENDPOINT_ENV = "KANNA_VISUAL_BROWSER_WS"
const PLATFORM = "linux/amd64"
const SERVER_PORT = "3000"
const PLAYWRIGHT_MOUNT = "/playwright-core"
const READY_TIMEOUT_MS = 60_000
const READY_POLL_MS = 100

export interface PinnedBrowser {
  env: Record<string, string>
  stop(): void
}

export function pinnedBrowserConnection(): { wsEndpoint: string; exposeNetwork: string } {
  const wsEndpoint = process.env[ENDPOINT_ENV]
  if (!wsEndpoint) throw new Error("the visual suite renders in the pinned browser container, which bun run test:visual starts; " + ENDPOINT_ENV + " is not set")
  return { wsEndpoint, exposeNetwork: "<loopback>" }
}

function docker(args: string[]): string {
  try {
    return execFileSync("docker", args, { stdio: ["ignore", "pipe", "inherit"] }).toString().trim()
  } catch (cause) {
    throw new Error("docker " + (args[0] ?? "") + " failed; the visual suite needs a running Docker engine to render in its pinned browser", { cause })
  }
}

async function accepting(url: string): Promise<boolean> {
  try {
    await fetch(url)
    return true
  } catch {
    return false
  }
}

export async function startPinnedBrowser(): Promise<PinnedBrowser> {
  const manifest = createRequire(import.meta.url).resolve("playwright-core/package.json")
  const version = stringField(parseJsonObject(readFileSync(manifest, "utf8")) ?? {}, "version")
  if (!version) throw new Error("no version in " + manifest)
  const container = docker(["run", "--platform", PLATFORM, "--detach", "--rm", "--init", "--ipc=host", "--publish", "127.0.0.1::" + SERVER_PORT, "--volume", dirname(manifest) + ":" + PLAYWRIGHT_MOUNT + ":ro", "mcr.microsoft.com/playwright:v" + version + "-noble", "node", PLAYWRIGHT_MOUNT + "/cli.js", "run-server", "--unsafe", "--host", "0.0.0.0", "--port", SERVER_PORT])
  const stop = () => { docker(["rm", "--force", container]) }
  try {
    const address = docker(["port", container, SERVER_PORT + "/tcp"]).split("\n")[0] ?? ""
    const deadline = Date.now() + READY_TIMEOUT_MS
    while (!(await accepting("http://" + address))) {
      if (Date.now() > deadline) throw new Error("the pinned browser container did not listen on " + address)
      await sleep(READY_POLL_MS)
    }
    return { env: { [ENDPOINT_ENV]: "ws://" + address + "/" }, stop }
  } catch (cause) {
    stop()
    throw cause
  }
}
