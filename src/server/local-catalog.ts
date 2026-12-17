import path from "node:path"
import type { SlashCommand } from "#shared/types.ts"
import type { SkillRosterEntry } from "#shared/kanna-system-prompt.ts"
import type { CatalogKind, CatalogScope, RawCatalogEntry } from "#server/local-catalog-io.adapter.ts"

export interface LocalCatalogScanner {
  (args: { cwd: string; homeDir?: string }): RawCatalogEntry[]
}

export interface LocalCatalogStatMtimes {
  (paths: readonly string[]): number[]
}

export interface LocalCatalogServiceOptions {
  scan: LocalCatalogScanner
  statMtimes?: LocalCatalogStatMtimes
  cacheTtlMs?: number
  now?: () => number
  homeDir: string
}

export interface LocalSkillSource {
  name: string
  scope: CatalogScope
  pluginName: string | null
  filePath: string
}

interface CacheRow {
  entries: SlashCommand[]
  winners: Map<string, RawCatalogEntry>
  skills: SkillRosterEntry[]
  skillSources: LocalSkillSource[]
  stamps: Map<string, number>
  expiresAt: number
}

export interface CatalogLocations {
  projectSkills: string
  projectCommands: string
  projectSettings: string
  projectLocalSettings: string
  personalSkills: string
  personalCommands: string
  personalSettings: string
  installedPlugins: string
}

export function catalogLocations(args: { cwd: string; homeDir: string }): CatalogLocations {
  return {
    projectSkills: path.join(args.cwd, ".claude", "skills"),
    projectCommands: path.join(args.cwd, ".claude", "commands"),
    projectSettings: path.join(args.cwd, ".claude", "settings.json"),
    projectLocalSettings: path.join(args.cwd, ".claude", "settings.local.json"),
    personalSkills: path.join(args.homeDir, ".claude", "skills"),
    personalCommands: path.join(args.homeDir, ".claude", "commands"),
    personalSettings: path.join(args.homeDir, ".claude", "settings.json"),
    installedPlugins: path.join(args.homeDir, ".claude", "plugins", "installed_plugins.json"),
  }
}

export function catalogRootDirs(args: { cwd: string; homeDir: string }): string[] {
  return Object.values(catalogLocations(args))
}

export interface ParsedFrontmatter {
  name: string | null
  description: string
  argumentHint: string
  userInvocable: boolean
}

export function parseFrontmatter(head: string): ParsedFrontmatter {
  const empty: ParsedFrontmatter = { name: null, description: "", argumentHint: "", userInvocable: true }
  if (!head.startsWith("---")) return empty
  const closingIdx = head.indexOf("\n---", 3)
  if (closingIdx < 0) return empty
  const body = head.slice(3, closingIdx).replace(/^\r?\n/, "")
  let name: string | null = null
  let description = ""
  let argumentHint = ""
  let userInvocable = true
  for (const rawLine of body.split(/\r?\n/)) {
    const line = rawLine.trimEnd()
    if (!line || line.startsWith("#")) continue
    const colon = line.indexOf(":")
    if (colon < 0) continue
    const key = line.slice(0, colon).trim().toLowerCase()
    let value = line.slice(colon + 1).trim()
    if (value.startsWith('"') && value.endsWith('"') && value.length >= 2) {
      value = value.slice(1, -1)
    } else if (value.startsWith("'") && value.endsWith("'") && value.length >= 2) {
      value = value.slice(1, -1)
    }
    switch (key) {
      case "name":
        name = value || null
        break
      case "description":
        description = value
        break
      case "argument-hint":
      case "argument_hint":
      case "argumenthint":
        argumentHint = value
        break
      case "user-invocable":
      case "user_invocable":
      case "userinvocable":
        userInvocable = !/^(false|no|0)$/i.test(value)
        break
    }
  }
  return { name, description, argumentHint, userInvocable }
}

const SCOPE_PRIORITY: Record<CatalogScope, number> = {
  project: 3,
  personal: 2,
  plugin: 1,
}

const KIND_PRIORITY: Record<CatalogKind, number> = {
  skill: 2,
  command: 1,
}

function normaliseKey(name: string): string {
  return name.toLowerCase()
}

function pickStronger(a: RawCatalogEntry, b: RawCatalogEntry): RawCatalogEntry {
  if (SCOPE_PRIORITY[a.scope] !== SCOPE_PRIORITY[b.scope]) {
    return SCOPE_PRIORITY[a.scope] > SCOPE_PRIORITY[b.scope] ? a : b
  }
  if (KIND_PRIORITY[a.kind] !== KIND_PRIORITY[b.kind]) {
    return KIND_PRIORITY[a.kind] > KIND_PRIORITY[b.kind] ? a : b
  }
  return a
}

function toSlashCommand(entry: RawCatalogEntry): SlashCommand {
  return {
    name: entry.name,
    description: entry.description,
    argumentHint: entry.argumentHint,
    kind: entry.kind,
    scope: entry.scope,
  }
}

function pickWinners(
  raw: readonly RawCatalogEntry[],
  opts: { requireUserInvocable: boolean },
): Map<string, RawCatalogEntry> {
  const winners = new Map<string, RawCatalogEntry>()
  for (const entry of raw) {
    if (opts.requireUserInvocable && !entry.userInvocable) continue
    const key = normaliseKey(entry.name)
    const existing = winners.get(key)
    winners.set(key, existing ? pickStronger(existing, entry) : entry)
  }
  return winners
}

export function reduceCatalog(raw: readonly RawCatalogEntry[]): SlashCommand[] {
  return [...pickWinners(raw, { requireUserInvocable: true }).values()]
    .map(toSlashCommand)
    .sort((a, b) => a.name.localeCompare(b.name))
}

export function reduceSkillRoster(raw: readonly RawCatalogEntry[]): SkillRosterEntry[] {
  return [...pickWinners(raw, { requireUserInvocable: false }).values()]
    .filter((entry) => entry.kind === "skill")
    .map((entry) => ({
      name: entry.name,
      description: entry.description,
      filePath: entry.filePath,
    }))
    .sort((a, b) => a.name.localeCompare(b.name))
}

export function reduceSkillSources(raw: readonly RawCatalogEntry[]): LocalSkillSource[] {
  return raw
    .filter((entry) => entry.kind === "skill")
    .map((entry) => ({ name: entry.name, scope: entry.scope, pluginName: entry.pluginName, filePath: entry.filePath }))
    .sort((a, b) => a.filePath.localeCompare(b.filePath))
}

export class LocalCatalogService {
  private readonly cache = new Map<string, CacheRow>()
  private readonly scan: LocalCatalogScanner
  private readonly statMtimes: LocalCatalogStatMtimes | undefined
  private readonly ttl: number
  private readonly now: () => number
  readonly homeDir: string

  constructor(opts: LocalCatalogServiceOptions) {
    this.scan = opts.scan
    this.statMtimes = opts.statMtimes
    this.ttl = opts.cacheTtlMs ?? 300_000
    this.now = opts.now ?? Date.now
    this.homeDir = opts.homeDir
  }

  list(cwd: string): SlashCommand[] {
    return this.row(cwd).entries
  }

  resolve(cwd: string, name: string): RawCatalogEntry | null {
    return this.row(cwd).winners.get(normaliseKey(name)) ?? null
  }

  skills(cwd: string): SkillRosterEntry[] {
    return this.row(cwd).skills
  }

  skillSources(cwd: string): LocalSkillSource[] {
    return this.row(cwd).skillSources
  }

  private row(cwd: string): CacheRow {
    const now = this.now()
    const cached = this.cache.get(cwd)
    if (cached && cached.expiresAt > now && this.stampsUnchanged(cached.stamps)) return cached
    const raw = this.scan({ cwd, homeDir: this.homeDir })
    const row: CacheRow = {
      entries: reduceCatalog(raw),
      winners: pickWinners(raw, { requireUserInvocable: true }),
      skills: reduceSkillRoster(raw),
      skillSources: reduceSkillSources(raw),
      stamps: this.readStamps(cwd, raw),
      expiresAt: now + this.ttl,
    }
    this.cache.set(cwd, row)
    return row
  }

  private stampsUnchanged(stamps: Map<string, number>): boolean {
    if (!this.statMtimes || stamps.size === 0) return false
    const paths = [...stamps.keys()]
    const current = this.statMtimes(paths)
    return paths.every((p, i) => current[i] === stamps.get(p))
  }

  private readStamps(cwd: string, raw: readonly RawCatalogEntry[]): Map<string, number> {
    if (!this.statMtimes) return new Map()
    const paths = [
      ...catalogRootDirs({ cwd, homeDir: this.homeDir }),
      ...new Set(raw.map((entry) => entry.filePath)),
    ]
    const current = this.statMtimes(paths)
    return new Map(paths.map((p, i) => [p, current[i] ?? 0]))
  }

  invalidate(cwd?: string): void {
    if (cwd) {
      this.cache.delete(cwd)
    } else {
      this.cache.clear()
    }
  }
}
