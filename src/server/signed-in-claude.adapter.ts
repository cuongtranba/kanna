import { createHash } from "node:crypto"
import { readFile } from "node:fs/promises"
import { userInfo } from "node:os"
import { join } from "node:path"
import { nonEmptyStringField, objectField, parseJsonObject } from "#shared/json.ts"
import { currentHomeDir } from "#server/home-dir.adapter.ts"
import { spawnCapture } from "#server/process-utils.adapter.ts"
import { configuredClaudeExecutable } from "#server/claude-spawn-helpers.ts"
import { projectProcessEnv } from "#server/project-process-env.ts"

const PROVIDER_VARIABLE = /^(ANTHROPIC_|CLAUDE)/
const SIGNED_IN_HOME = "CLAUDE_CONFIG_DIR"

export function signedInCliEnv(): NodeJS.ProcessEnv {
  const kept = Object.entries(projectProcessEnv(process.env))
    .filter(([name]) => name === SIGNED_IN_HOME || !PROVIDER_VARIABLE.test(name))
  return { ...Object.fromEntries(kept), GIT_TERMINAL_PROMPT: "0" }
}

export function claudeCommand(...args: string[]): string[] {
  return [configuredClaudeExecutable(process.env) ?? "claude", ...args]
}

export interface SignedInAccount {
  readonly accessToken: string
  readonly organizationUuid: string | null
}

const KEYCHAIN_TIMEOUT_MS = 5_000

async function keychainCredentials(env: NodeJS.ProcessEnv, configDir: string): Promise<string | null> {
  const ownFolder = env.CLAUDE_CONFIG_DIR ? `-${createHash("sha256").update(configDir).digest("hex").slice(0, 8)}` : ""
  const run = await spawnCapture(
    ["security", "find-generic-password", "-a", env.USER || userInfo().username, "-w", "-s", `Claude Code-credentials${ownFolder}`],
    { signal: AbortSignal.timeout(KEYCHAIN_TIMEOUT_MS) },
  ).catch(() => null)
  return run?.exitCode === 0 && run.stdout.trim() ? run.stdout.trim() : null
}

function fieldIn(text: string | null, section: string, field: string): string | null {
  const owner = objectField(parseJsonObject(text ?? "") ?? {}, section)
  return owner ? nonEmptyStringField(owner, field) : null
}

export async function readSignedInAccount(
  env: NodeJS.ProcessEnv = process.env,
  platform: NodeJS.Platform = process.platform,
): Promise<SignedInAccount | null> {
  const configDir = env.CLAUDE_CONFIG_DIR ?? join(currentHomeDir(), ".claude")
  const textOf = (path: string) => readFile(path, "utf8").catch(() => null)
  const credentials = (platform === "darwin" ? await keychainCredentials(env, configDir) : null)
    ?? await textOf(join(configDir, ".credentials.json"))
  const accessToken = fieldIn(credentials, "claudeAiOauth", "accessToken")
  if (accessToken === null) return null
  const account = await textOf(join(env.CLAUDE_CONFIG_DIR ?? currentHomeDir(), ".claude.json"))
  return { accessToken, organizationUuid: fieldIn(account, "oauthAccount", "organizationUuid") }
}
