import path from "node:path"
import { stat } from "node:fs/promises"
import { spawnCapture, type CapturedRun } from "#server/process-utils.adapter.ts"
import { readTextFileOrThrow } from "#server/diff-store-io.adapter.ts"
import type { InstalledPackage, PackageInventorySnapshot, PackageKind } from "#shared/packages/types.ts"
import { parseSkillLock } from "#shared/packages/parse-skill-lock.ts"
import { parseClaudePluginList, parseClaudePluginsFile } from "#shared/packages/parse-claude-plugins.ts"
import { parseCodexPluginList } from "#shared/packages/parse-codex-plugins.ts"
import { getGlobalSkillLockPath } from "#server/skills-cli.ts"
import { errorMessage } from "#shared/errors.ts"
import { currentHomeDir } from "#server/home-dir.adapter.ts"
import { isJsonObject, safeJsonParse, type JsonValue } from "#shared/json.ts"

const PLUGIN_LIST_DEADLINE_MS = 30_000

export interface PackageInventoryHost {
  env: NodeJS.ProcessEnv
  run: typeof spawnCapture
  pluginListDeadlineMs: number
}

interface SourceResult {
  packages: InstalledPackage[]
  error: string | null
}

const AGENT_DIRS: ReadonlyArray<{ agent: string; dir: string }> = [
  { agent: "claude-code", dir: ".claude/skills" },
  { agent: "codex", dir: ".codex/skills" },
]

async function pathExists(p: string): Promise<boolean> {
  try {
    await stat(p)
    return true
  } catch {
    return false
  }
}

async function buildAgentPresenceMap(skillNames: string[], home: string): Promise<Map<string, string[]>> {
  const presenceMap = new Map<string, string[]>()

  for (const name of skillNames) {
    const agents: string[] = []
    for (const { agent, dir } of AGENT_DIRS) {
      const skillPath = path.join(home, dir, name)
      if (await pathExists(skillPath)) {
        agents.push(agent)
      }
    }
    presenceMap.set(name, agents)
  }

  return presenceMap
}

async function readSkillPackages({ env }: PackageInventoryHost): Promise<SourceResult> {
  const lockPath = getGlobalSkillLockPath(env)
  let raw: JsonValue
  try {
    const parsed = safeJsonParse(await readTextFileOrThrow(lockPath))
    if (parsed === null) return { packages: [], error: null }
    raw = parsed
  } catch {
    return { packages: [], error: null }
  }

  const skillNames = extractSkillNamesFromLock(raw)
  const presenceMap = await buildAgentPresenceMap(skillNames, currentHomeDir(env))

  return parseSkillLock(raw, presenceMap)
}

function extractSkillNamesFromLock(raw: JsonValue): string[] {
  if (!isJsonObject(raw)) return []
  const skills = raw.skills
  if (!isJsonObject(skills)) return []
  return Object.keys(skills)
}

function runPluginList(cli: "claude" | "codex", { env, run, pluginListDeadlineMs }: PackageInventoryHost): Promise<CapturedRun> {
  return run([cli, "plugin", "list", "--json"], {
    cwd: currentHomeDir(env),
    env,
    signal: AbortSignal.timeout(pluginListDeadlineMs),
  })
}

async function readClaudePluginPackages(host: PackageInventoryHost): Promise<SourceResult> {
  try {
    const { stdout, exitCode } = await runPluginList("claude", host)
    if (exitCode === 0) {
      const raw = safeJsonParse(stdout)
      if (raw !== null) return parseClaudePluginList(raw)
    }
  } catch {
  }

  const fallbackPath = path.join(currentHomeDir(host.env), ".claude", "plugins", "installed_plugins.json")
  try {
    const raw = safeJsonParse(await readTextFileOrThrow(fallbackPath))
    if (raw === null) return { packages: [], error: null }
    return parseClaudePluginsFile(raw)
  } catch {
    return { packages: [], error: null }
  }
}

async function readCodexPluginPackages(host: PackageInventoryHost): Promise<SourceResult> {
  try {
    const { stdout, exitCode } = await runPluginList("codex", host)
    if (exitCode === 0) {
      const raw = safeJsonParse(stdout)
      if (raw !== null) return parseCodexPluginList(raw)
    }
    return { packages: [], error: null }
  } catch {
    return { packages: [], error: null }
  }
}

export async function readPackageInventory(overrides: Partial<PackageInventoryHost> = {}): Promise<PackageInventorySnapshot> {
  const host: PackageInventoryHost = {
    env: process.env,
    run: spawnCapture,
    pluginListDeadlineMs: PLUGIN_LIST_DEADLINE_MS,
    ...overrides,
  }
  const errors: Array<{ kind: PackageKind; message: string }> = []

  const [skillResult, claudeResult, codexResult] = await Promise.all([
    readSkillPackages(host).catch((e: Error): SourceResult => {
      errors.push({ kind: "skill", message: errorMessage(e) })
      return { packages: [], error: null }
    }),
    readClaudePluginPackages(host).catch((e: Error): SourceResult => {
      errors.push({ kind: "claude-plugin", message: errorMessage(e) })
      return { packages: [], error: null }
    }),
    readCodexPluginPackages(host).catch((e: Error): SourceResult => {
      errors.push({ kind: "codex-plugin", message: errorMessage(e) })
      return { packages: [], error: null }
    }),
  ])

  if (skillResult.error) {
    errors.push({ kind: "skill", message: skillResult.error })
  }
  if (claudeResult.error) {
    errors.push({ kind: "claude-plugin", message: claudeResult.error })
  }
  if (codexResult.error) {
    errors.push({ kind: "codex-plugin", message: codexResult.error })
  }

  return {
    packages: [
      ...skillResult.packages,
      ...claudeResult.packages,
      ...codexResult.packages,
    ],
    errors,
    readAt: Date.now(),
  }
}
