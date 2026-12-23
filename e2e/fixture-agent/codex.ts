#!/usr/bin/env bun
import { randomUUID } from "node:crypto"
import { appendFileSync, readFileSync } from "node:fs"
import { dirname, join } from "node:path"
import { createInterface } from "node:readline"

interface Scenario {
  reply?: string
  hold?: string
}

const SCENARIO_FILE = "fixture-agent-scenarios.json"
const logPath = process.env.KANNA_FIXTURE_AGENT_LOG
let threadId: string | null = null
let heldTurn: string | null = null

function send(message: object) {
  process.stdout.write(JSON.stringify(message) + "\n")
}

function record(entry: object) {
  if (logPath) appendFileSync(logPath, JSON.stringify({ agent: "codex", ...entry }) + "\n")
}

function scenarioFor(prompt: string): Scenario | null {
  if (!logPath) return null
  try {
    const scenarios: Record<string, Scenario> = JSON.parse(readFileSync(join(dirname(logPath), SCENARIO_FILE), "utf8"))
    return scenarios[prompt] ?? null
  } catch {
    return null
  }
}

function promptOf(params: { input?: Array<{ text?: string }> }): string {
  return (params.input ?? []).map((part) => part.text ?? "").join("")
}

function say(turnId: string, text: string) {
  send({ method: "item/completed", params: { threadId, turnId, item: { type: "agentMessage", id: randomUUID(), text } } })
}

function complete(turnId: string, status: "completed" | "interrupted") {
  send({ method: "turn/completed", params: { threadId, turn: { id: turnId, status, items: [], error: null } } })
}

function startTurn(id: string, params: { input?: Array<{ text?: string }> }) {
  const prompt = promptOf(params)
  const turnId = randomUUID()
  record({ kind: "prompt", prompt, session: threadId })
  send({ id, result: { turn: { id: turnId, status: "inProgress", items: [], error: null } } })
  const scenario = scenarioFor(prompt)
  if (scenario?.hold !== undefined) {
    say(turnId, scenario.hold)
    heldTurn = turnId
    return
  }
  say(turnId, scenario?.reply ?? "Fixture agent reply: " + prompt)
  complete(turnId, "completed")
}

function answer(message: { id?: string | number; method?: string; params?: { threadId?: string; input?: Array<{ text?: string }> } }) {
  const { id, method, params } = message
  if (id === undefined || method === undefined) return
  const requestId = String(id)
  record({ kind: "request", method })
  switch (method) {
    case "initialize":
      send({ id, result: { userAgent: "kanna-e2e-codex-fixture" } })
      return
    case "model/list":
      send({ id, result: { data: [], nextCursor: null } })
      return
    case "thread/start":
    case "thread/fork":
      threadId = randomUUID()
      send({ id, result: { thread: { id: threadId } } })
      return
    case "thread/resume":
      threadId = params?.threadId ?? randomUUID()
      send({ id, result: { thread: { id: threadId } } })
      return
    case "turn/start":
      startTurn(requestId, params ?? {})
      return
    case "turn/interrupt": {
      send({ id, result: {} })
      if (heldTurn !== null) complete(heldTurn, "interrupted")
      heldTurn = null
      return
    }
    default:
      send({ id, error: { message: "the Codex fixture does not implement " + method } })
  }
}

if (process.argv[2] !== "app-server") {
  process.stderr.write("the Codex fixture only runs as an app-server\n")
  process.exit(2)
}
record({ kind: "spawn" })
createInterface({ input: process.stdin }).on("line", (line) => {
  if (!line.trim()) return
  answer(JSON.parse(line))
})
