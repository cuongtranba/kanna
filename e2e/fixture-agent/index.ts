import { readFile } from "node:fs/promises"
import { dirname, join } from "node:path"
import { fileURLToPath } from "node:url"

const executable = join(dirname(fileURLToPath(import.meta.url)), "claude.ts")

export const HOLD_MARK = "[hold]"

export function fixtureAgentEnv(kannaHome: string): Record<string, string> {
  return { CLAUDE_EXECUTABLE: executable, KANNA_FIXTURE_AGENT_LOG: join(kannaHome, "fixture-agent.log") }
}

export async function fixtureAgentPrompts(kannaHome: string): Promise<string[]> {
  const log = await readFile(join(kannaHome, "fixture-agent.log"), "utf8").catch(() => "")
  return log.split("\n").filter((line) => line.length > 0).map((line) => JSON.parse(line)).filter((entry) => entry.kind === "prompt").map((entry) => entry.prompt)
}
