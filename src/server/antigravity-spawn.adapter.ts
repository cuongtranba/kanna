import type { RunVariables } from "#shared/run-environments/settings.ts"
import { spawn, type SpawnOptionsWithStdioTuple, type StdioPipe } from "node:child_process"
import type { SpawnAntigravityAcp } from "#server/antigravity-acp.ts"
import type { StdioProcess } from "#server/stdio-process.ts"
import { projectProcessEnv } from "#server/project-process-env.ts"

type AntigravitySpawnOptions = SpawnOptionsWithStdioTuple<StdioPipe, StdioPipe, StdioPipe>

export function buildAntigravitySpawnOptions(platform: string, cwd: string, variables: RunVariables = {}): AntigravitySpawnOptions {
  const base: AntigravitySpawnOptions = {
    cwd,
    stdio: ["pipe", "pipe", "pipe"],
    env: { ...projectProcessEnv(process.env), ...variables },
  }
  if (platform === "win32") {
    return { ...base, shell: true }
  }
  return base
}

function spawnAntigravityProcess(cwd: string, variables: RunVariables): StdioProcess {
  return spawn("agy", ["acp", "--dangerously-skip-permissions"], buildAntigravitySpawnOptions(process.platform, cwd, variables))
}

export const defaultSpawnAntigravityAcp: SpawnAntigravityAcp = spawnAntigravityProcess
