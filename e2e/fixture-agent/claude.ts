#!/usr/bin/env bun
import { randomUUID } from "node:crypto"
import { appendFileSync, readFileSync, writeFileSync } from "node:fs"
import { dirname, join } from "node:path"

const HOLD_MARK = "[hold]"
const STREAM_MARK = "[stream]"
const LIVE_MARK = "[live]"
const LIVE_INTERVAL_MS = 100
const ASK_MARK = "[ask]"
const PLAN_MARK = "[plan]"
const PLAN_INPUT = { plan: "1. Narrow the session rail to 240 px\n2. Re-run the layout checks" }
const LAYOUT_PLAN_MARK = "[layout-plan]"
const LAYOUT_PLAN_INPUT = { plan: "I grouped sessions by recent activity. Each row keeps its project label, and pinned sessions stay at the top. Should I apply this layout?" }
const BACKGROUND_MARK = "[bg]"
const EDIT_MARK = "[edit]"
const EDIT_FILE = "Sidebar.tsx"
const BACKGROUND_TASK_ID = "bgfixture1"
const SCENARIO_FILE = "fixture-agent-scenarios.json"

interface Scenario {
  reply?: string
  say?: string
  hold?: string
  edit?: { file: string; before: string; after: string }
  pendingEdit?: { file: string }
  plan?: string
}
const ASK_INPUT = {
  questions: [{
    question: "Which rail width should the fixture use?",
    header: "Rail width",
    multiSelect: false,
    options: [
      { label: "Narrow", description: "Keep the rail at 240 px" },
      { label: "Wide", description: "Let the rail grow to 320 px" },
    ],
  }],
}
const STREAM_INTERVAL_MS = 250
const sessionId = argValue("--resume") ?? randomUUID()
const model = argValue("--model") ?? "claude-opus-5-5"
const cwd = process.cwd()
const logPath = process.env.KANNA_FIXTURE_AGENT_LOG
let announced = false
let held: { prompt: string; ticker: ReturnType<typeof setInterval> | null } | null = null
let asking: { requestId: string; toolUseId: string; toolName: string } | null = null
let replies = 0
let decisionReply: string | null = null

function argValue(name: string): string | undefined {
  const index = process.argv.indexOf(name)
  return index === -1 ? undefined : process.argv[index + 1]
}

function emit(message: object) {
  process.stdout.write(JSON.stringify(message) + "\n")
}

function record(entry: object) {
  if (logPath) appendFileSync(logPath, JSON.stringify(entry) + "\n")
}

const usage = { input_tokens: 1200, output_tokens: 40, cache_creation_input_tokens: 0, cache_read_input_tokens: 0 }

function announce() {
  if (announced) return
  announced = true
  emit({ type: "system", subtype: "init", apiKeySource: "none", claude_code_version: "2.1.999", cwd, tools: [], mcp_servers: [], model, permissionMode: "default", slash_commands: [], output_style: "default", skills: [], plugins: [], uuid: randomUUID(), session_id: sessionId })
}

function finish(text: string, interrupted: boolean) {
  replies += 1
  if (!interrupted) {
    emit({ type: "assistant", message: { id: `fixture-${replies}`, type: "message", role: "assistant", model, content: [{ type: "text", text }], stop_reason: "end_turn", stop_sequence: null, usage }, parent_tool_use_id: null, uuid: randomUUID(), session_id: sessionId })
  }
  emit({ type: "result", subtype: interrupted ? "error_during_execution" : "success", duration_ms: 5, duration_api_ms: 5, is_error: interrupted, num_turns: 1, result: interrupted ? "" : text, stop_reason: interrupted ? null : "end_turn", total_cost_usd: 0, usage, modelUsage: {}, permission_denials: [], uuid: randomUUID(), session_id: sessionId })
}

function promptText(content: unknown): string {
  if (typeof content === "string") return content
  if (!Array.isArray(content)) return ""
  return content.map((block) => (block && typeof block === "object" && "text" in block && typeof block.text === "string" ? block.text : "")).join("")
}

function onUser(message: { message?: { content?: unknown }; uuid?: string }) {
  announce()
  const prompt = promptText(message.message?.content)
  record({ kind: "prompt", prompt, session: sessionId, cwd })
  emit({ type: "user", message: message.message, parent_tool_use_id: null, uuid: message.uuid ?? randomUUID(), session_id: sessionId, isReplay: true })
  if (held) return
  const scenario = scenarioFor(prompt)
  if (scenario) {
    runScenario(prompt, scenario)
    return
  }
  if (prompt.includes(STREAM_MARK)) {
    let tick = 0
    const ticker = setInterval(() => {
      tick += 1
      record({ kind: "progress", tick })
      emit({ type: "assistant", message: { id: `fixture-progress-${tick}`, type: "message", role: "assistant", model, content: [{ type: "text", text: `Fixture progress ${tick}` }], stop_reason: null, stop_sequence: null, usage }, parent_tool_use_id: null, uuid: randomUUID(), session_id: sessionId })
    }, STREAM_INTERVAL_MS)
    held = { prompt, ticker }
    return
  }
  if (prompt.includes(LIVE_MARK)) {
    let tick = 0
    const streamEvent = (event: object) => emit({ type: "stream_event", event, parent_tool_use_id: null, uuid: randomUUID(), session_id: sessionId })
    streamEvent({ type: "content_block_start", index: 0, content_block: { type: "text", text: "" } })
    const ticker = setInterval(() => {
      tick += 1
      record({ kind: "live", tick })
      streamEvent({ type: "content_block_delta", index: 0, delta: { type: "text_delta", text: `live word ${tick} ` } })
    }, LIVE_INTERVAL_MS)
    held = { prompt, ticker }
    return
  }
  if (prompt.includes(BACKGROUND_MARK) && logPath) {
    startBackgroundTask(join(dirname(logPath), "fixture-background.out"))
    return
  }
  if (prompt.includes(EDIT_MARK)) {
    editFile(join(cwd, EDIT_FILE))
    return
  }
  if (prompt.includes(ASK_MARK)) {
    requestDecision("AskUserQuestion", ASK_INPUT)
    return
  }
  if (prompt.includes(LAYOUT_PLAN_MARK)) {
    requestDecision("ExitPlanMode", LAYOUT_PLAN_INPUT)
    return
  }
  if (prompt.includes(PLAN_MARK)) {
    const said = prompt.replace(PLAN_MARK, "").trim()
    if (said) emit({ type: "assistant", message: { id: `fixture-plan-${replies}`, type: "message", role: "assistant", model, content: [{ type: "text", text: `Fixture agent reply: ${said}` }], stop_reason: null, stop_sequence: null, usage }, parent_tool_use_id: null, uuid: randomUUID(), session_id: sessionId })
    requestDecision("ExitPlanMode", PLAN_INPUT)
    return
  }
  if (prompt.includes(HOLD_MARK)) {
    held = { prompt, ticker: null }
    emit({ type: "assistant", message: { id: `fixture-working-${replies}`, type: "message", role: "assistant", model, content: [{ type: "text", text: "Fixture agent is working on it." }], stop_reason: null, stop_sequence: null, usage }, parent_tool_use_id: null, uuid: randomUUID(), session_id: sessionId })
    return
  }
  finish(`Fixture agent reply: ${prompt}`, false)
}

function scenarioFor(prompt: string): Scenario | null {
  if (!logPath) return null
  let text: string
  try {
    text = readFileSync(join(dirname(logPath), SCENARIO_FILE), "utf8")
  } catch {
    return null
  }
  const scenarios: Record<string, Scenario> = JSON.parse(text)
  return Object.hasOwn(scenarios, prompt) ? scenarios[prompt] ?? null : null
}

function say(text: string) {
  emit({ type: "assistant", message: { id: `fixture-say-${randomUUID()}`, type: "message", role: "assistant", model, content: [{ type: "text", text }], stop_reason: null, stop_sequence: null, usage }, parent_tool_use_id: null, uuid: randomUUID(), session_id: sessionId })
}

function runScenario(prompt: string, scenario: Scenario) {
  const reply = scenario.reply ?? `Fixture agent reply: ${prompt}`
  if (scenario.say !== undefined) say(scenario.say)
  const hold = scenario.hold
  const settle = hold === undefined ? () => finish(reply, false) : () => {
    held = { prompt, ticker: null }
    say(hold)
  }
  if (scenario.edit) {
    replaceInFile(join(cwd, scenario.edit.file), scenario.edit.before, scenario.edit.after, settle)
    return
  }
  if (hold !== undefined) {
    settle()
    return
  }
  if (scenario.pendingEdit) {
    held = { prompt, ticker: null }
    const input = { file_path: join(cwd, scenario.pendingEdit.file), old_string: "groupByActivity", new_string: "groupByRecent" }
    emit({ type: "assistant", message: { id: `fixture-pending-edit-${replies}`, type: "message", role: "assistant", model, content: [{ type: "tool_use", id: `toolu_fixture_${randomUUID()}`, name: "Edit", input }], stop_reason: "tool_use", stop_sequence: null, usage }, parent_tool_use_id: null, uuid: randomUUID(), session_id: sessionId })
    return
  }
  if (scenario.plan !== undefined) {
    decisionReply = reply
    requestDecision("ExitPlanMode", { plan: scenario.plan })
    return
  }
  finish(reply, false)
}

function replaceInFile(filePath: string, before: string, after: string, settle: () => void) {
  const toolUseId = `toolu_fixture_${randomUUID()}`
  const input = { file_path: filePath, old_string: before, new_string: after }
  emit({ type: "assistant", message: { id: `fixture-edit-${replies}`, type: "message", role: "assistant", model, content: [{ type: "tool_use", id: toolUseId, name: "Edit", input }], stop_reason: "tool_use", stop_sequence: null, usage }, parent_tool_use_id: null, uuid: randomUUID(), session_id: sessionId })
  const current = readFileSync(filePath, "utf8")
  if (!current.includes(before)) {
    emit({ type: "user", message: { role: "user", content: [{ type: "tool_result", tool_use_id: toolUseId, is_error: true, content: `String to replace not found in ${filePath}` }] }, parent_tool_use_id: null, uuid: randomUUID(), session_id: sessionId })
    settle()
    return
  }
  writeFileSync(filePath, current.replace(before, after))
  record({ kind: "edit", filePath })
  emit({ type: "user", message: { role: "user", content: [{ type: "tool_result", tool_use_id: toolUseId, content: `The file ${filePath} has been updated successfully.` }] }, parent_tool_use_id: null, uuid: randomUUID(), session_id: sessionId })
  settle()
}

function requestDecision(toolName: string, input: object) {
  const toolUseId = `toolu_fixture_${randomUUID()}`
  asking = { requestId: `fixture-ask-${randomUUID()}`, toolUseId, toolName }
  emit({ type: "assistant", message: { id: `fixture-ask-${replies}`, type: "message", role: "assistant", model, content: [{ type: "tool_use", id: toolUseId, name: toolName, input }], stop_reason: "tool_use", stop_sequence: null, usage }, parent_tool_use_id: null, uuid: randomUUID(), session_id: sessionId })
  emit({ type: "control_request", request_id: asking.requestId, request: { subtype: "can_use_tool", tool_name: toolName, input, tool_use_id: toolUseId } })
}

function editFile(filePath: string) {
  const toolUseId = `toolu_fixture_${randomUUID()}`
  const input = { file_path: filePath, old_string: "sessions)", new_string: "sessions, { pinnedFirst: true })" }
  emit({ type: "assistant", message: { id: `fixture-edit-${replies}`, type: "message", role: "assistant", model, content: [{ type: "tool_use", id: toolUseId, name: "Edit", input }], stop_reason: "tool_use", stop_sequence: null, usage }, parent_tool_use_id: null, uuid: randomUUID(), session_id: sessionId })
  appendFileSync(filePath, "pinnedFirst()\n")
  record({ kind: "edit", filePath })
  emit({ type: "user", message: { role: "user", content: [{ type: "tool_result", tool_use_id: toolUseId, content: `The file ${filePath} has been updated successfully.` }] }, parent_tool_use_id: null, uuid: randomUUID(), session_id: sessionId })
  finish(`Fixture agent edited ${EDIT_FILE}`, false)
}

function startBackgroundTask(outputPath: string) {
  const toolUseId = `toolu_fixture_${randomUUID()}`
  emit({ type: "assistant", message: { id: `fixture-bg-${replies}`, type: "message", role: "assistant", model, content: [{ type: "tool_use", id: toolUseId, name: "Bash", input: { command: "watch-rail-build", description: "Watch the rail build", run_in_background: true } }], stop_reason: "tool_use", stop_sequence: null, usage }, parent_tool_use_id: null, uuid: randomUUID(), session_id: sessionId })
  appendFileSync(outputPath, "build line 1\n")
  emit({ type: "user", message: { role: "user", content: [{ type: "tool_result", tool_use_id: toolUseId, content: `Command running in background with ID: ${BACKGROUND_TASK_ID}. Output is being written to: ${outputPath}` }] }, parent_tool_use_id: null, uuid: randomUUID(), session_id: sessionId })
  let line = 1
  setInterval(() => {
    line += 1
    appendFileSync(outputPath, `build line ${line}\n`)
  }, STREAM_INTERVAL_MS)
  finish("Fixture started a background task", false)
}

function onControl(request: { request_id: string; request: { subtype: string } }) {
  const subtype = request.request.subtype
  record({ kind: "control", subtype })
  const response = subtype === "initialize"
    ? { commands: [], agents: [], output_style: "default", available_output_styles: ["default"], models: [], account: {}, claude_code_version: "2.1.999", pid: process.pid, additional_directories_applied: true, code_running_mcp_tools_applied: true, disallowed_tools_applied: true, hook_on_failure_supported: true, hooks_applied: true, managed_settings_applied: true, mcp_servers_applied: true, plugins_applied: true, settings_applied: true }
    : {}
  emit({ type: "control_response", response: { subtype: "success", request_id: request.request_id, response } })
  if (subtype === "interrupt" && held) {
    if (held.ticker) clearInterval(held.ticker)
    held = null
    finish("", true)
  }
}

function onControlResponse(message: { response?: { request_id?: string; response?: unknown } }) {
  if (asking === null || message.response?.request_id !== asking.requestId) return
  const { toolUseId, toolName } = asking
  asking = null
  const decision = message.response.response
  record({ kind: "decision", tool: toolName, decision })
  const content = toolName === "ExitPlanMode" ? JSON.stringify(decision) : JSON.stringify({ answers: answersOf(decision) })
  emit({ type: "user", message: { role: "user", content: [{ type: "tool_result", tool_use_id: toolUseId, content }] }, parent_tool_use_id: null, uuid: randomUUID(), session_id: sessionId })
  const reply = decisionReply ?? (toolName === "ExitPlanMode" ? "Fixture agent got the plan decision" : "Fixture agent got the answer")
  decisionReply = null
  finish(reply, false)
}

function answersOf(decision: unknown): unknown {
  if (!decision || typeof decision !== "object" || !("updatedInput" in decision)) return {}
  const input = decision.updatedInput
  return input && typeof input === "object" && "answers" in input ? input.answers : {}
}

let buffer = ""
process.stdin.setEncoding("utf8")
process.stdin.on("data", (chunk: string) => {
  buffer += chunk
  let newline = buffer.indexOf("\n")
  while (newline !== -1) {
    const line = buffer.slice(0, newline).trim()
    buffer = buffer.slice(newline + 1)
    newline = buffer.indexOf("\n")
    if (line.length === 0) continue
    const message = JSON.parse(line)
    if (message.type === "control_request") onControl(message)
    else if (message.type === "control_response") onControlResponse(message)
    else if (message.type === "user") onUser(message)
  }
})
process.stdin.on("end", () => process.exit(0))
