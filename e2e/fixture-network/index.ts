import { existsSync, readFileSync } from "node:fs"

export interface EgressEntry {
  url: string
  outcome: "served" | "blocked"
}

function isEgressEntry(value: { url?: string; outcome?: string }): value is EgressEntry {
  return typeof value.url === "string" && (value.outcome === "served" || value.outcome === "blocked")
}

export function fixtureEgressLog(path: string): EgressEntry[] {
  if (!existsSync(path)) return []
  return readFileSync(path, "utf8")
    .split("\n")
    .filter((line) => line.length > 0)
    .map((line) => JSON.parse(line))
    .filter(isEgressEntry)
}
