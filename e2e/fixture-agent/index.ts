import { readFile } from "node:fs/promises"
import { dirname, join } from "node:path"
import { fileURLToPath } from "node:url"

const executable = join(dirname(fileURLToPath(import.meta.url)), "claude.ts")

export const HOLD_MARK = "[hold]"
export const STREAM_MARK = "[stream]"

export function fixtureAgentEnv(kannaHome: string): Record<string, string> {
  return { CLAUDE_EXECUTABLE: executable, KANNA_FIXTURE_AGENT_LOG: join(kannaHome, "fixture-agent.log") }
}

async function fixtureAgentLog(kannaHome: string): Promise<Array<{ kind: string; prompt?: string; tick?: number }>> {
  const log = await readFile(join(kannaHome, "fixture-agent.log"), "utf8").catch(() => "")
  return log.split("\n").filter((line) => line.length > 0).map((line) => JSON.parse(line))
}

export async function fixtureAgentPrompts(kannaHome: string): Promise<string[]> {
  return (await fixtureAgentLog(kannaHome)).flatMap((entry) => (entry.kind === "prompt" && entry.prompt !== undefined ? [entry.prompt] : []))
}

export async function fixtureAgentProgressTicks(kannaHome: string): Promise<number> {
  return (await fixtureAgentLog(kannaHome)).filter((entry) => entry.kind === "progress").length
}
