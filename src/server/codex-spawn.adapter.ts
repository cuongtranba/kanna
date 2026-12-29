import type { RunVariables } from "#shared/run-environments/settings.ts"
import { spawn, type SpawnOptionsWithStdioTuple, type StdioPipe } from "node:child_process"
import type { SpawnCodexAppServer } from "#server/codex-app-server.ts"
import type { StdioProcess } from "#server/stdio-process.ts"
import { projectProcessEnv } from "#server/project-process-env.ts"

type CodexSpawnOptions = SpawnOptionsWithStdioTuple<StdioPipe, StdioPipe, StdioPipe>

export function buildCodexSpawnOptions(platform: string, cwd: string, variables: RunVariables = {}): CodexSpawnOptions {
  const base: CodexSpawnOptions = {
    cwd,
    stdio: ["pipe", "pipe", "pipe"],
    env: { ...projectProcessEnv(process.env), ...variables },
  }
  if (platform === "win32") {
    return { ...base, shell: true }
  }
  return base
}

function spawnCodexProcess(cwd: string, variables: RunVariables): StdioProcess {
  return spawn("codex", ["app-server"], buildCodexSpawnOptions(process.platform, cwd, variables))
}

export const defaultSpawnCodexAppServer: SpawnCodexAppServer = spawnCodexProcess
