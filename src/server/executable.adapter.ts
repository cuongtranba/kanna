import { existsSync } from "node:fs"
import { dirname, join } from "node:path"

export const PLUGIN_BUILD_ROLE = "__plugin-build"
export const PLUGIN_HOST_ROLE = "__plugin-host"

export type ProcessRole = typeof PLUGIN_BUILD_ROLE | typeof PLUGIN_HOST_ROLE

const ENTRY_PATH = join(import.meta.dirname, "main.adapter.ts")

export function programCommand(): readonly [string, ...string[]] {
  return Bun.isStandaloneExecutable ? [process.execPath] : [process.execPath, ENTRY_PATH]
}

export function roleCommand(role: ProcessRole): readonly [string, ...string[]] {
  return [...programCommand(), role]
}

export function bunCommand(): string | null {
  return Bun.isStandaloneExecutable ? Bun.which("bun") : process.execPath
}

export function findInstalledFile(startDir: string, packageFile: string): string | undefined {
  for (let dir = startDir; ; dir = dirname(dir)) {
    const candidate = join(dir, "node_modules", packageFile)
    if (existsSync(candidate)) return candidate
    if (dir === dirname(dir)) return undefined
  }
}

export function installedClaudeExecutable(): string | undefined {
  if (!Bun.isStandaloneExecutable) return undefined
  return findInstalledFile(
    dirname(process.execPath),
    `@anthropic-ai/claude-agent-sdk-${process.platform}-${process.arch}/claude`,
  )
}
