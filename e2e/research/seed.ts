import { mkdir, writeFile } from "node:fs/promises"
import { join } from "node:path"

const WORDS = ["rail", "spacing", "column", "anchor", "history", "measure", "layout", "scroll", "viewport", "pixel", "row", "prepend"]

function seeded(seed: number) {
  let state = seed >>> 0
  return () => {
    state = (state + 0x6d2b79f5) >>> 0
    let t = state
    t = Math.imul(t ^ (t >>> 15), t | 1)
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61)
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

export async function seedVariableSession(home: string, sessionId: string, turns: number, title: string, answerSuffix = "") {
  const cwd = join(home, "work/alpha/kanna-app")
  const dir = join(home, ".claude", "projects", cwd.replace(/[^a-zA-Z0-9]/g, "-"))
  await mkdir(dir, { recursive: true })
  const random = seeded(1414)
  const start = Date.UTC(2026, 11, 1, 8, 0, 0)
  const base = { sessionId, cwd, version: "2.1.0" }
  const lines: string[] = []
  for (let turn = 1; turn <= turns; turn += 1) {
    const words = Array.from({ length: 6 + Math.floor(random() * 90) }, (_, index) => WORDS[(turn + index * 7) % WORDS.length]).join(" ")
    lines.push(JSON.stringify({ ...base, type: "user", uuid: `${sessionId}-u${turn}`, timestamp: new Date(start + turn * 2_000).toISOString(), message: { role: "user", content: turn === 1 ? title : `Question ${turn} about the rail` } }))
    lines.push(JSON.stringify({ ...base, type: "assistant", uuid: `${sessionId}-a${turn}`, timestamp: new Date(start + turn * 2_000 + 1_000).toISOString(), message: { id: `${sessionId}-m${turn}`, role: "assistant", model: "claude-opus-5-5", content: [{ type: "text", text: `Answer ${turn}: ${words}.${answerSuffix}` }] } }))
  }
  await writeFile(join(dir, `${sessionId}.jsonl`), lines.join("\n") + "\n")
}
