import { readFile, writeFile } from "node:fs/promises"
import { join } from "node:path"

export const HOLD_MARK = "[hold]"
export const STREAM_MARK = "[stream]"
export const LIVE_MARK = "[live]"
export const ASK_MARK = "[ask]"
export const PLAN_MARK = "[plan]"
export const LAYOUT_PLAN_MARK = "[layout-plan]"
export const BACKGROUND_MARK = "[bg]"
export const EDIT_MARK = "[edit]"
export const LEAK_PROBE = "kanna-e2e-leak-probe"

export interface FixtureScenario {
  reply?: string
  say?: string
  hold?: string
  edit?: { file: string; before: string; after: string }
  pendingEdit?: { file: string }
  plan?: string
}

export async function writeFixtureScenarios(kannaHome: string, scenarios: Readonly<Record<string, FixtureScenario>>): Promise<void> {
  await writeFile(join(kannaHome, "fixture-agent-scenarios.json"), JSON.stringify(scenarios))
}

export interface FixtureAgentEntry {
  kind: string
  prompt?: string
  session?: string
  cwd?: string
  tick?: number
  command?: string
  leaked?: string[]
  tool?: string
  decision?: { behavior?: string; message?: string; updatedInput?: { answers?: Record<string, string | string[]> } }
}

export async function fixtureAgentLog(kannaHome: string): Promise<FixtureAgentEntry[]> {
  const log = await readFile(join(kannaHome, "fixture-agent.log"), "utf8").catch(() => "")
  return log.split("\n").filter((line) => line.length > 0).map((line) => JSON.parse(line))
}

export async function fixtureAgentPrompts(kannaHome: string): Promise<string[]> {
  return (await fixtureAgentLog(kannaHome)).flatMap((entry) => (entry.kind === "prompt" && entry.prompt !== undefined ? [entry.prompt] : []))
}

export async function fixtureAgentDecisions(kannaHome: string): Promise<NonNullable<FixtureAgentEntry["decision"]>[]> {
  return (await fixtureAgentLog(kannaHome)).flatMap((entry) => (entry.kind === "decision" && entry.decision !== undefined ? [entry.decision] : []))
}

export async function fixtureAgentToolDecisions(kannaHome: string, tool: string): Promise<NonNullable<FixtureAgentEntry["decision"]>[]> {
  return (await fixtureAgentLog(kannaHome)).flatMap((entry) => (entry.kind === "decision" && entry.tool === tool && entry.decision !== undefined ? [entry.decision] : []))
}

export async function fixtureAgentProgressTicks(kannaHome: string): Promise<number> {
  return (await fixtureAgentLog(kannaHome)).filter((entry) => entry.kind === "progress").length
}

export async function fixtureAgentLiveTicks(kannaHome: string): Promise<number> {
  return (await fixtureAgentLog(kannaHome)).filter((entry) => entry.kind === "live").length
}
