import { homedir } from "node:os"
import process from "node:process"
import { readSecretFile } from "#server/cli-bootstrap.adapter.ts"
import { hasCommand, spawnDetached, spawnSyncCapture } from "#server/process-utils.adapter.ts"
import { log } from "#shared/log.ts"
import { APP_NAME, CLI_COMMAND, getDataDir, getDataDirDisplay, LOG_PREFIX, PACKAGE_NAME } from "#shared/branding.ts"
import type { ShareMode } from "#shared/share.ts"
import { assertNoHostOverride, getShareCliFlag, isShareEnabled, isTokenShareMode } from "#shared/share.ts"
import type { UpdateInstallErrorCode } from "#shared/types.ts"
import { PROD_SERVER_PORT } from "#shared/ports.ts"
import { runPluginCli } from "#server/plugin-cli-dispatch.ts"
import { openChatGptAdvisor, type ChatGptAdvisor } from "#server/chatgpt/chatgpt-advisor.ts"
import { runChatGptCli } from "#server/chatgpt/chatgpt-cli.ts"
import { configurePluginService } from "#server/plugins/plugin-service-host.ts"
import { createInstalledPluginStore } from "#server/plugins/installed-plugin-store.ts"
import { AppSettingsManager } from "#server/app-settings.ts"
import { CLI_DISABLE_SELF_UPDATE_ENV_VAR, CLI_SUPPRESS_OPEN_ONCE_ENV_VAR } from "#server/restart.ts"
import { logShareDetails, renderTerminalQr, startShareTunnel, type StartedShareTunnel } from "#server/share.ts"

export interface CliOptions {
  port: number
  host: string
  openBrowser: boolean
  share: ShareMode
  password: string | null
  strictPort: boolean
}

export interface CliUpdateOptions {
  version: string
  fetchLatestVersion: (packageName: string) => Promise<string>
  installVersion: (packageName: string, version: string) => UpdateInstallAttemptResult
  argv: string[]
  command: string
}

export interface StartedCli {
  kind: "started"
  stop: () => Promise<void>
}

export interface RestartingCli {
  kind: "restarting"
  reason: "startup_update" | "ui_update"
}

export interface ExitedCli {
  kind: "exited"
  code: number
}

export type CliRunResult = StartedCli | RestartingCli | ExitedCli

type CliEnv = Readonly<Record<string, string | undefined>>

export interface CliRuntimeDeps {
  version: string
  bunVersion: string
  startServer: (options: CliOptions & {
    update: CliUpdateOptions
    onMigrationProgress?: (message: string) => void
    trustProxy?: boolean
  }) => Promise<{ port: number; stop: () => Promise<void> }>
  fetchLatestVersion: (packageName: string) => Promise<string>
  installVersion: (packageName: string, version: string) => UpdateInstallAttemptResult
  openUrl: (url: string) => void
  log: (message: string) => void
  warn: (message: string) => void
  preparePluginService?: () => Promise<void>
  chatgptAdvisor?: ChatGptAdvisor
  env?: CliEnv
  renderShareQr?: (url: string) => Promise<string>
  startShareTunnel?: (localUrl: string, shareMode: Exclude<ShareMode, false>) => Promise<StartedShareTunnel>
}

export interface UpdateInstallAttemptResult {
  ok: boolean
  errorCode: UpdateInstallErrorCode | null
  userTitle: string | null
  userMessage: string | null
}

type ParsedArgs =
  | { kind: "run"; options: CliOptions }
  | { kind: "help" }
  | { kind: "version" }
  | { kind: "plugin"; args: string[] }
  | { kind: "chatgpt"; args: string[] }

const MINIMUM_BUN_VERSION = "1.3.5"

function throwShareConflict(share: Exclude<ShareMode, false>, hostFlag: "--host" | "--remote"): never {
  throw new Error(`${getShareCliFlag(share)} cannot be used with ${hostFlag}`)
}

function printHelp() {
  log.info(`${APP_NAME} — local-only project chat UI

Usage:
  ${CLI_COMMAND} [options]
  ${CLI_COMMAND} <command> [args]

Commands:
  plugin install <sourceDir>
                       Compile and install a plugin from a directory
  plugin ls            List installed plugins
  plugin reload <id>   Restart a plugin, picking up a rebuilt bundle
  plugin logs <id> [--tail <n>]
                       Print a plugin's most recent log lines
  chatgpt login [--new] [--port <number>]
                       Sign in with ChatGPT so agents can ask GPT on your plan
  chatgpt status       Show the host ID, profiles and plan usage state
  chatgpt select <profileId>
                       Choose which signed-in profile agents use
  chatgpt logout       Revoke the selected profile's refresh token

Options:
  --port <number>      Port to listen on (default: ${PROD_SERVER_PORT})
  --host <host>        Bind to a specific host or IP
  --remote             Shortcut for --host 0.0.0.0
  --share              Create a public Cloudflare quick tunnel with terminal QR
  --cloudflared <token>
                       Run a named Cloudflare tunnel from a token
  --cloudflared-token-file <path>
                       Same, with the token read from a file
  --password <secret>  Require a password before loading the app
  --password-file <path>
                       Same, with the password read from a file
  --strict-port        Fail instead of trying another port
  --no-open            Don't open browser automatically
  --version            Print version and exit
  --help               Show this help message`)
}

const SECRET_FILE_FLAGS: ReadonlySet<string> = new Set(["--password-file", "--cloudflared-token-file"])

function secretFlagValue(flag: string, next: string | undefined): string {
  if (!next || next.startsWith("-")) throw new Error(`Missing value for ${flag}`)
  return SECRET_FILE_FLAGS.has(flag) ? readSecretFile(next) : next
}

export function parseArgs(argv: string[]): ParsedArgs {
  if (argv[0] === "plugin") {
    return { kind: "plugin", args: argv.slice(1) }
  }
  if (argv[0] === "chatgpt") {
    return { kind: "chatgpt", args: argv.slice(1) }
  }

  let port = PROD_SERVER_PORT
  let host = "127.0.0.1"
  let openBrowser = true
  let share: ShareMode = false
  let password: string | null = null
  let sawHost = false
  let sawRemote = false
  let strictPort = false

  for (let index = 0; index < argv.length; index += 1) {
    const arg = argv[index]
    if (arg === "--version" || arg === "-v") {
      return { kind: "version" }
    }
    if (arg === "--help" || arg === "-h") {
      return { kind: "help" }
    }
    if (arg === "--port") {
      const next = argv[index + 1]
      if (!next) throw new Error("Missing value for --port")
      port = Number(next)
      index += 1
      continue
    }
    if (arg === "--host") {
      const next = argv[index + 1]
      if (!next || next.startsWith("-")) throw new Error("Missing value for --host")
      if (isShareEnabled(share)) {
        throwShareConflict(share, "--host")
      }
      host = next
      sawHost = true
      index += 1
      continue
    }
    if (arg === "--remote") {
      if (isShareEnabled(share)) {
        throwShareConflict(share, "--remote")
      }
      host = "0.0.0.0"
      sawRemote = true
      continue
    }
    if (arg === "--share") {
      assertNoHostOverride("--share", sawHost, sawRemote)
      share = "quick"
      continue
    }
    if (arg === "--cloudflared" || arg === "--cloudflared-token-file") {
      assertNoHostOverride("--cloudflared", sawHost, sawRemote)
      share = { kind: "token", token: secretFlagValue(arg, argv[index + 1]) }
      index += 1
      continue
    }
    if (arg === "--no-open") {
      openBrowser = false
      continue
    }
    if (arg === "--password" || arg === "--password-file") {
      password = secretFlagValue(arg, argv[index + 1])
      index += 1
      continue
    }
    if (arg === "--strict-port") {
      strictPort = true
      continue
    }
    if (!arg.startsWith("-")) throw new Error(`Unexpected positional argument: ${arg}`)
  }

  return {
    kind: "run",
    options: {
      port,
      host,
      openBrowser,
      share,
      password,
      strictPort,
    },
  }
}

export function compareVersions(currentVersion: string, latestVersion: string) {
  const currentParts = normalizeVersion(currentVersion)
  const latestParts = normalizeVersion(latestVersion)
  const length = Math.max(currentParts.length, latestParts.length)

  for (let index = 0; index < length; index += 1) {
    const current = currentParts[index] ?? 0
    const latest = latestParts[index] ?? 0
    if (current === latest) continue
    return current < latest ? -1 : 1
  }

  return 0
}

function normalizeVersion(version: string) {
  return version
    .trim()
    .replace(/^v/i, "")
    .split("-")[0]
    .split(".")
    .map((part) => Number.parseInt(part, 10))
    .filter((part) => Number.isFinite(part))
}

async function maybeSelfUpdate(deps: CliRuntimeDeps, env: CliEnv) {
  if (env[CLI_DISABLE_SELF_UPDATE_ENV_VAR] === "1") {
    return null
  }

  deps.log(`${LOG_PREFIX} checking for updates`)

  let latestVersion: string
  try {
    latestVersion = await deps.fetchLatestVersion(PACKAGE_NAME)
  }
  catch (error) {
    deps.warn(`${LOG_PREFIX} update check failed, continuing current version`)
    if (error instanceof Error && error.message) {
      deps.warn(`${LOG_PREFIX} ${error.message}`)
    }
    return null
  }

  if (!latestVersion || compareVersions(deps.version, latestVersion) >= 0) {
    return null
  }

  deps.log(`${LOG_PREFIX} installing ${PACKAGE_NAME}@${latestVersion}`)
  const installResult = deps.installVersion(PACKAGE_NAME, latestVersion)
  if (!installResult.ok) {
    deps.warn(`${LOG_PREFIX} update failed, continuing current version`)
    if (installResult.userMessage) {
      deps.warn(`${LOG_PREFIX} ${installResult.userMessage}`)
    }
    return null
  }

  deps.log(`${LOG_PREFIX} restarting into updated version`)
  return "startup_update"
}

async function preparePluginServiceFromSettings(): Promise<void> {
  const settings = new AppSettingsManager()
  await settings.initialize()
  configurePluginService(createInstalledPluginStore(settings))
}

export async function runCli(argv: string[], deps: CliRuntimeDeps): Promise<CliRunResult> {
  const { env = process.env } = deps
  const parsedArgs = parseArgs(argv)
  if (parsedArgs.kind === "version") {
    deps.log(deps.version)
    return { kind: "exited", code: 0 }
  }
  if (parsedArgs.kind === "help") {
    printHelp()
    return { kind: "exited", code: 0 }
  }
  if (parsedArgs.kind === "plugin") {
    await (deps.preparePluginService ?? preparePluginServiceFromSettings)()
    return { kind: "exited", code: await runPluginCli(parsedArgs.args, { log: deps.log, warn: deps.warn }) }
  }
  if (parsedArgs.kind === "chatgpt") {
    const advisor = deps.chatgptAdvisor ?? openChatGptAdvisor(getDataDir(homedir(), env))
    return { kind: "exited", code: await runChatGptCli(parsedArgs.args, { advisor, openUrl: deps.openUrl, log: deps.log, warn: deps.warn }) }
  }

  if (compareVersions(deps.bunVersion, MINIMUM_BUN_VERSION) < 0) {
    deps.warn(`${LOG_PREFIX} Bun ${MINIMUM_BUN_VERSION}+ is required for the embedded terminal. Current Bun: ${deps.bunVersion}`)
    return { kind: "exited", code: 1 }
  }

  const shouldRestart = await maybeSelfUpdate(deps, env)
  if (shouldRestart !== null) {
    return { kind: "restarting", reason: shouldRestart }
  }

  const { port, stop } = await deps.startServer({
    ...parsedArgs.options,
    trustProxy: isShareEnabled(parsedArgs.options.share),
    onMigrationProgress: deps.log,
    update: {
      version: deps.version,
      fetchLatestVersion: deps.fetchLatestVersion,
      installVersion: deps.installVersion,
      argv,
      command: CLI_COMMAND,
    },
  })
  const bindHost = parsedArgs.options.host
  const displayHost = isShareEnabled(parsedArgs.options.share) || bindHost === "127.0.0.1" || bindHost === "0.0.0.0" ? "localhost" : bindHost
  const launchUrl = `http://${displayHost}:${port}`
  let shareTunnelStop: (() => void) | null = null

  deps.log(`${LOG_PREFIX} listening on http://${bindHost}:${port}`)
  deps.log(`${LOG_PREFIX} data dir: ${getDataDirDisplay(env)}`)

  const suppressOpenBrowser = env[CLI_SUPPRESS_OPEN_ONCE_ENV_VAR] === "1"
  if (isShareEnabled(parsedArgs.options.share)) {
    try {
      const shareTunnel = await (deps.startShareTunnel ?? ((localUrl, shareMode) => startShareTunnel(localUrl, shareMode, {
        log: (message) => deps.log(`${LOG_PREFIX} ${message}`),
      })))(launchUrl, parsedArgs.options.share)
      shareTunnelStop = shareTunnel.stop
      if (shareTunnel.publicUrl) {
        await logShareDetails(deps.log, shareTunnel.publicUrl, launchUrl, deps.renderShareQr ?? renderTerminalQr)
      } else {
        deps.warn(`${LOG_PREFIX} named tunnel started but no public hostname was detected`)
        if (isTokenShareMode(parsedArgs.options.share)) {
          deps.warn(`${LOG_PREFIX} use the hostname configured for the provided Cloudflare tunnel token`)
        }
        deps.log("Local URL:")
        deps.log(launchUrl)
      }
    } catch (error) {
      await stop()
      deps.warn(`${LOG_PREFIX} failed to start Cloudflare share tunnel`)
      if (error instanceof Error && error.message) {
        deps.warn(`${LOG_PREFIX} ${error.message}`)
      }
      return { kind: "exited", code: 1 }
    }
  }

  if (parsedArgs.options.openBrowser && !isShareEnabled(parsedArgs.options.share) && !suppressOpenBrowser) {
    deps.openUrl(launchUrl)
  }

  return {
    kind: "started",
    stop: async () => {
      shareTunnelStop?.()
      await stop()
    },
  }
}

export function openUrl(url: string) {
  const platform = process.platform
  if (platform === "darwin") {
    void spawnDetached("open", [url]).catch(() => {})
  } else if (platform === "win32") {
    void spawnDetached("cmd", ["/c", "start", "", url]).catch(() => {})
  } else {
    void spawnDetached("xdg-open", [url]).catch(() => {})
  }
  log.info(`${LOG_PREFIX} opened in default browser`)
}

export async function fetchLatestPackageVersion(packageName: string) {
  const response = await fetch(`https://registry.npmjs.org/${encodeURIComponent(packageName)}/latest`)
  if (!response.ok) {
    throw new Error(`registry returned ${response.status}`)
  }

  const payload: { version?: string } = await response.json()
  if (typeof payload.version !== "string" || !payload.version.trim()) {
    throw new Error("registry response did not include a version")
  }

  return payload.version
}

export function classifyInstallVersionFailure(output: string): UpdateInstallAttemptResult {
  const normalizedOutput = output.trim()
  if (/No version matching .* found|failed to resolve/i.test(normalizedOutput)) {
    return {
      ok: false,
      errorCode: "version_not_live_yet",
      userTitle: "Update not live yet",
      userMessage: "This update is still propagating. Try again in a few minutes.",
    }
  }

  return {
    ok: false,
    errorCode: "install_failed",
    userTitle: "Update failed",
    userMessage: "Kanna could not install the update. Try again later.",
  }
}

export type SupportedInstaller = "bun" | "npm" | "pnpm" | "yarn"

export interface InstallCommandPlan {
  command: string
  args: string[]
}

export interface ResolveInstallCommandDeps {
  packageName: string
  version: string
  env: NodeJS.ProcessEnv
  hasCommand: (cmd: string) => boolean
  binaryPath: string | undefined
}

export type ResolvedInstallCommand =
  | { kind: "ok"; installer: SupportedInstaller | "custom"; plan: InstallCommandPlan }
  | { kind: "missing"; result: UpdateInstallAttemptResult }

const INSTALLER_PRIORITY: SupportedInstaller[] = ["bun", "npm", "pnpm", "yarn"]

function detectInstallerFromPath(binaryPath: string | undefined): SupportedInstaller | null {
  if (!binaryPath) return null
  const lower = binaryPath.toLowerCase()
  if (/[/\\]\.bun[/\\]/.test(lower)) return "bun"
  if (/[/\\](?:\.local[/\\]share[/\\])?pnpm[/\\]/.test(lower)) return "pnpm"
  if (/[/\\]\.yarn[/\\]/.test(lower)) return "yarn"
  return null
}

function buildInstallerPlan(installer: SupportedInstaller, packageName: string, version: string): InstallCommandPlan {
  const spec = `${packageName}@${version}`
  switch (installer) {
    case "bun":
      return { command: "bun", args: ["install", "-g", spec] }
    case "npm":
      return { command: "npm", args: ["install", "-g", spec] }
    case "pnpm":
      return { command: "pnpm", args: ["add", "-g", spec] }
    case "yarn":
      return { command: "yarn", args: ["global", "add", spec] }
  }
}

export function resolveInstallCommand(deps: ResolveInstallCommandDeps): ResolvedInstallCommand {
  const override = deps.env.KANNA_UPDATE_COMMAND?.trim()
  if (override) {
    const substituted = override
      .replaceAll("{version}", deps.version)
      .replaceAll("{package}", deps.packageName)
    return {
      kind: "ok",
      installer: "custom",
      plan: { command: "sh", args: ["-c", substituted] },
    }
  }

  const detected = detectInstallerFromPath(deps.binaryPath)
  if (detected && deps.hasCommand(detected)) {
    return { kind: "ok", installer: detected, plan: buildInstallerPlan(detected, deps.packageName, deps.version) }
  }

  for (const installer of INSTALLER_PRIORITY) {
    if (deps.hasCommand(installer)) {
      return { kind: "ok", installer, plan: buildInstallerPlan(installer, deps.packageName, deps.version) }
    }
  }

  return {
    kind: "missing",
    result: {
      ok: false,
      errorCode: "command_missing",
      userTitle: "Package manager not found",
      userMessage:
        "Kanna could not find npm, bun, pnpm, or yarn to install the update. Set KANNA_UPDATE_COMMAND to override.",
    },
  }
}

export function installPackageVersion(packageName: string, version: string) {
  const resolved = resolveInstallCommand({
    packageName,
    version,
    env: process.env,
    hasCommand,
    binaryPath: process.argv[1],
  })
  if (resolved.kind === "missing") {
    return resolved.result
  }

  const { command, args } = resolved.plan
  const result = spawnSyncCapture(command, args)
  const { stdout, stderr } = result
  if (stdout) process.stdout.write(stdout)
  if (stderr) process.stderr.write(stderr)
  if (result.status === 0) {
    return {
      ok: true,
      errorCode: null,
      userTitle: null,
      userMessage: null,
    } satisfies UpdateInstallAttemptResult
  }

  return classifyInstallVersionFailure(`${stdout}\n${stderr}`)
}
