
import { spawn } from "node:child_process"
import { mkdir, readFile, writeFile } from "node:fs/promises"
import { dirname, join } from "node:path"
import { fileURLToPath } from "node:url"
import { test, expect } from "@playwright/test"
import { bootKanna, kannaCliInvocation, type KannaBoot } from "#e2e/boot.ts"
import { wsCommand } from "#e2e/ws-command.ts"

const repoRoot = join(dirname(fileURLToPath(import.meta.url)), "..")

const FIXTURE_PLUGIN_DIR = join(repoRoot, "src", "server", "__fixtures__", "plugins", "hello")
const PLUGIN_ID = "hello"

const CLI_TIMEOUT_MS = 60_000

const TEST_TIMEOUT_MS = 120_000

function settingsFilePath(kannaHome: string): string {
  return join(kannaHome, ".kanna", "data", "settings.json")
}

function pluginBuildDir(kannaHome: string, id: string): string {
  return join(kannaHome, ".kanna", "plugins", id, "build")
}

function runPluginCli(kannaHome: string, args: readonly string[]): Promise<string> {
  return new Promise((resolve, reject) => {
    const invocation = kannaCliInvocation(kannaHome, ["plugin", ...args])
    const child = spawn(invocation.command, invocation.args, {
      cwd: invocation.cwd,
      env: invocation.env,
      stdio: ["ignore", "pipe", "pipe"],
    })

    let output = ""
    child.stdout.on("data", (chunk: Buffer) => (output += chunk.toString()))
    child.stderr.on("data", (chunk: Buffer) => (output += chunk.toString()))

    const timer = setTimeout(() => {
      child.kill("SIGKILL")
      reject(new Error(`kanna plugin ${args.join(" ")} timed out after ${String(CLI_TIMEOUT_MS)}ms\n${output}`))
    }, CLI_TIMEOUT_MS)

    child.once("error", (error) => {
      clearTimeout(timer)
      reject(error)
    })

    child.once("exit", (code) => {
      clearTimeout(timer)
      if (code === 0) resolve(output)
      else reject(new Error(`kanna plugin ${args.join(" ")} exited with code ${String(code)}\n${output}`))
    })
  })
}

async function enablePluginsInSettings(kannaHome: string): Promise<void> {
  const path = settingsFilePath(kannaHome)
  const raw: unknown = JSON.parse(await readFile(path, "utf8"))
  if (typeof raw !== "object" || raw === null) throw new Error(`${path} is not a JSON object`)

  const settings = raw as Record<string, unknown>
  const installed = settings.installedPlugins
  if (!Array.isArray(installed) || installed.length === 0) {
    throw new Error(`${path} records no installedPlugins — the CLI install did not persist`)
  }

  settings.plugins = { enabled: true }
  settings.installedPlugins = installed.map((entry: unknown) => ({
    ...(entry as Record<string, unknown>),
    enabled: true,
  }))
  await writeFile(path, JSON.stringify(settings, null, 2))
}

function seedWithHelloPlugin(enabled: boolean) {
  return async (kannaHome: string): Promise<void> => {
    await runPluginCli(kannaHome, ["install", FIXTURE_PLUGIN_DIR])
    if (enabled) await enablePluginsInSettings(kannaHome)
  }
}

test.describe("plugin system — disabled (the default)", () => {
  let boot: KannaBoot | undefined

  test.beforeAll(async () => {
    boot = await bootKanna({ seed: seedWithHelloPlugin(false) })
  })

  test.afterAll(async () => {
    await boot?.stop()
  })

  test("a plugin is installed on disk, yet every /api/plugins path answers 404", async ({ page }) => {
    test.setTimeout(TEST_TIMEOUT_MS)
    if (!boot) throw new Error("boot was not initialized — beforeAll must have failed")

    const clientBundleOnDisk = await readFile(join(pluginBuildDir(boot.kannaHome, PLUGIN_ID), "client.js"), "utf8")
    expect(clientBundleOnDisk).toContain("hello-plugin-surface")

    expect((await page.request.get(`${boot.baseUrl}/health`)).status()).toBe(200)

    for (const path of [
      `/api/plugins/${PLUGIN_ID}/client.js`,
      `/api/plugins/${PLUGIN_ID}/logs`,
    ]) {
      const response = await page.request.get(`${boot.baseUrl}${path}`)
      expect(response.status(), `GET ${path}`).toBe(404)
    }

    for (const path of [`/api/plugins/${PLUGIN_ID}/rpc`]) {
      const response = await page.request.post(`${boot.baseUrl}${path}`, {
        data: { method: "greeting.create", params: { name: "e2e" } },
      })
      expect(response.status(), `POST ${path}`).toBe(404)
    }

    await page.goto(boot.baseUrl)
    await expect(page.locator("[data-sidebar]")).toBeVisible({ timeout: 30_000 })
    await expect(page.getByTestId("plugin-sidebar-items")).toHaveCount(0)
  })
})

test.describe("plugin system — enabled with the hello plugin installed", () => {
  let boot: KannaBoot | undefined

  test.beforeAll(async () => {
    boot = await bootKanna({ seed: seedWithHelloPlugin(true) })
  })

  test.afterAll(async () => {
    await boot?.stop()
  })

  test("client.js serves the real bundle, uncacheable", async ({ page }) => {
    test.setTimeout(TEST_TIMEOUT_MS)
    if (!boot) throw new Error("boot was not initialized — beforeAll must have failed")

    const bundleResponse = await page.request.get(`${boot.baseUrl}/api/plugins/${PLUGIN_ID}/client.js`)
    expect(bundleResponse.status()).toBe(200)
    expect(bundleResponse.headers()["content-type"]).toContain("text/javascript")
    expect(bundleResponse.headers()["cache-control"]).toBe("no-store")

    const bundle = await bundleResponse.text()
    expect(bundle).toContain("hello-plugin-surface")
    expect(bundle).toContain('require("react")')
    expect(bundle).toContain('require("react/jsx-runtime")')
  })

  test("a typed RPC round-trips through the plugin subprocess", async ({ page }) => {
    test.setTimeout(TEST_TIMEOUT_MS)
    if (!boot) throw new Error("boot was not initialized — beforeAll must have failed")

    const rpcResponse = await page.request.post(`${boot.baseUrl}/api/plugins/${PLUGIN_ID}/rpc`, {
      data: { method: "greeting.create", params: { name: "e2e" } },
    })
    expect(rpcResponse.status()).toBe(200)
    expect(await rpcResponse.json()).toEqual({ ok: true, output: { message: "Hello, e2e" } })

    const unknownResponse = await page.request.post(`${boot.baseUrl}/api/plugins/${PLUGIN_ID}/rpc`, {
      data: { method: "greeting.nope", params: {} },
    })
    expect(unknownResponse.status()).toBe(200)
    const unknown: { ok: boolean } = await unknownResponse.json()
    expect(unknown.ok).toBe(false)
  })

  test("the browser renders the plugin's contributed sidebar item", async ({ page }) => {
    test.setTimeout(TEST_TIMEOUT_MS)
    if (!boot) throw new Error("boot was not initialized — beforeAll must have failed")

    const pageErrors: string[] = []
    page.on("pageerror", (error) => pageErrors.push(String(error)))

    await page.goto(boot.baseUrl)
    await expect(page.locator("[data-sidebar]")).toBeVisible({ timeout: 30_000 })

    const helloItem = page.getByTestId(`plugin-sidebar-item:${PLUGIN_ID}:main`)
    await expect(helloItem).toBeVisible({ timeout: 30_000 })
    await expect(helloItem).toHaveText("Hello")

    expect(pageErrors, `page errors: ${pageErrors.join("; ")}`).toEqual([])
  })

  test("turning plugins off under an open plugin page shows a named fallback inside the shell, Settings › Kanna plugins follows the switch, and turning them on restores the page", async ({ page }) => {
    test.setTimeout(TEST_TIMEOUT_MS)
    if (!boot) throw new Error("boot was not initialized — beforeAll must have failed")
    const setPluginsEnabled = async (enabled: boolean) => {
      const envelope = JSON.parse(await wsCommand(page, `plugins-${String(enabled)}`, { type: "settings.writeAppSettingsPatch", patch: { plugins: { enabled } } }))
      expect(envelope.type).toBe("ack")
    }
    await page.setViewportSize({ width: 1440, height: 900 })

    await page.goto(`${boot.baseUrl}/settings/kanna-plugins`)
    const navItem = page.getByRole("button", { name: "Kanna plugins", exact: true })
    await expect(navItem).toHaveAttribute("aria-current", "page")
    const reload = page.getByTestId(`plugin-reload:${PLUGIN_ID}`)
    await reload.focus()
    await expect(reload).toBeFocused()
    await expect(page.getByText("Enabled", { exact: true })).toBeVisible()
    await page.reload()
    await expect(navItem).toHaveAttribute("aria-current", "page")

    await page.goto(`${boot.baseUrl}/settings/general`)
    await navItem.click()
    await expect(page).toHaveURL(`${boot.baseUrl}/settings/kanna-plugins`)

    await page.goto(boot.baseUrl)
    await page.getByTestId(`plugin-sidebar-item:${PLUGIN_ID}:main`).click()
    const surfaceUrl = page.url()
    await expect(page.getByText("hello-plugin-surface", { exact: true })).toBeVisible({ timeout: 30_000 })

    await setPluginsEnabled(false)
    await expect(page.getByTestId(`plugin-page-missing:${PLUGIN_ID}:main`)).toContainText("Check that it is installed and enabled")
    await expect(page.locator("[data-sidebar]")).toBeVisible()
    await expect(page.getByTestId("plugin-sidebar-items")).toHaveCount(0)
    await page.goto(`${boot.baseUrl}/settings/general`)
    await expect(page.getByRole("button", { name: "Kanna plugins", exact: true })).toHaveCount(0)

    await setPluginsEnabled(true)
    await page.goto(surfaceUrl)
    await expect(page.getByText("hello-plugin-surface", { exact: true })).toBeVisible({ timeout: 30_000 })
  })
test("in a chat the plugin's footer panel and its /hello:greet command only fill the composer, and turning plugins off removes both without blanking the chat until they are back", async ({ page }) => {
    test.setTimeout(TEST_TIMEOUT_MS)
    if (!boot) throw new Error("boot was not initialized — beforeAll must have failed")
    const projectDir = join(boot.kannaHome, "work", "plugin-host")
    await mkdir(projectDir, { recursive: true })
    await page.setViewportSize({ width: 1440, height: 900 })
    await page.goto(boot.baseUrl)
    await expect(page.locator("[data-sidebar]")).toBeVisible({ timeout: 30_000 })
    const ack = async (id: string, body: object) => {
      const envelope = JSON.parse(await wsCommand(page, id, body))
      expect(envelope.type).toBe("ack")
      return envelope.result ?? {}
    }
    const { projectId } = await ack("open-host", { type: "project.open", localPath: projectDir })
    const { chatId } = await ack("create-chat", { type: "chat.create", projectId })
    await page.goto(`${boot.baseUrl}/chat/${chatId}`)

    const pluginsHeading = page.getByRole("heading", { name: "Plugins", exact: true })
    await expect(pluginsHeading).toBeVisible({ timeout: 30_000 })
    await expect(page.getByText("hello-plugin-surface", { exact: true })).toBeVisible()

    const input = page.getByRole("textbox", { name: "Session input" })
    await input.click()
    await page.keyboard.type("/hello")
    const greet = page.getByRole("option").filter({ hasText: "/hello:greet" })
    await expect(greet).toContainText("Ask for a greeting")
    await greet.click()
    await expect(input).toHaveText("Greet the user warmly.")
    await expect(page.locator("[data-chat-id]").filter({ hasText: "Greet the user warmly." })).toHaveCount(0)

    await ack("plugins-off", { type: "settings.writeAppSettingsPatch", patch: { plugins: { enabled: false } } })
    await expect(pluginsHeading).toHaveCount(0)
    await expect(page.getByText("hello-plugin-surface", { exact: true })).toHaveCount(0)
    await expect(input).toBeVisible()
    await input.click()
    await page.keyboard.press("ControlOrMeta+a")
    await page.keyboard.type("/hello")
    await expect(page.getByRole("option").filter({ hasText: "/hello:greet" })).toHaveCount(0)
    await page.keyboard.press("Escape")

    await ack("plugins-on", { type: "settings.writeAppSettingsPatch", patch: { plugins: { enabled: true } } })
    await page.reload()
    await expect(page.getByRole("heading", { name: "Plugins", exact: true })).toBeVisible({ timeout: 30_000 })
    await expect(page.getByText("hello-plugin-surface", { exact: true })).toBeVisible()
  })
})
