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
