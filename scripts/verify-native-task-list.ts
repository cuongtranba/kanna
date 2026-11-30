import { query, type SDKMessage } from "@anthropic-ai/claude-agent-sdk"
import { rm } from "node:fs/promises"
import { homedir } from "node:os"
import { join } from "node:path"
import { claudeTaskListId } from "../src/shared/chat-tasks/types"
import { isJsonObject, type JsonValue } from "../src/shared/json"

interface Turn {
  sessionId: string
  listed: readonly ListedTask[]
  compacted: boolean
  errors: readonly string[]
}

interface ListedTask {
  id: string
  subject: string
  status: string
  blockedBy: readonly string[]
}

interface Check {
  name: string
  ok: boolean
  detail: string
}

const runTag = `probe-${Date.now().toString(36)}`
const listA = claudeTaskListId(`${runTag}-a`)
const listB = claudeTaskListId(`${runTag}-b`)
const model = process.env.KANNA_PROBE_MODEL
const cwd = process.cwd()

function listedTasks(result: JsonValue): ListedTask[] {
  if (!isJsonObject(result) || !Array.isArray(result.tasks)) return []
  return result.tasks.flatMap((entry) => {
    if (!isJsonObject(entry) || typeof entry.id !== "string") return []
    const blockedBy = Array.isArray(entry.blockedBy) ? entry.blockedBy.filter((id): id is string => typeof id === "string") : []
    return [{
      id: entry.id,
      subject: typeof entry.subject === "string" ? entry.subject : "",
      status: typeof entry.status === "string" ? entry.status : "",
      blockedBy,
    }]
  })
}

async function turn(prompt: string, listId: string, session: { resume?: string; fork?: boolean } = {}): Promise<Turn> {
  const out: { sessionId: string; listed: ListedTask[]; compacted: boolean; errors: string[] } = {
    sessionId: "",
    listed: [],
    compacted: false,
    errors: [],
  }
  const stream = query({
    prompt,
    options: {
      cwd,
      ...(model ? { model } : {}),
      tools: { type: "preset", preset: "claude_code" },
      allowedTools: ["TaskCreate", "TaskUpdate", "TaskGet", "TaskList"],
      permissionMode: "bypassPermissions",
      allowDangerouslySkipPermissions: true,
      settingSources: [],
      ...(session.resume ? { resume: session.resume } : {}),
      ...(session.fork ? { forkSession: true } : {}),
      env: { ...process.env, CLAUDE_CODE_TASK_LIST_ID: listId },
    },
  })
  for await (const message of stream) record(out, message)
  return out
}

function record(out: { sessionId: string; listed: ListedTask[]; compacted: boolean; errors: string[] }, message: SDKMessage): void {
  if (message.type === "system" && message.subtype === "init") out.sessionId = message.session_id
  if (message.type === "system" && message.subtype === "compact_boundary") out.compacted = true
  if (message.type === "result" && message.subtype !== "success") out.errors.push(message.subtype)
  if (message.type !== "user" || message.tool_use_result === undefined) return
  const listed = listedTasks(JSON.parse(JSON.stringify(message.tool_use_result)))
  if (listed.length > 0) out.listed = listed
}

function sameTasks(a: readonly ListedTask[], b: readonly ListedTask[]): boolean {
  const key = (tasks: readonly ListedTask[]) => JSON.stringify(tasks.map((task) => [task.id, task.subject, task.status, [...task.blockedBy].sort()]))
  return key(a) === key(b)
}

function check(name: string, ok: boolean, detail: readonly ListedTask[] | readonly string[]): Check {
  return { name, ok, detail: JSON.stringify(detail) }
}

const LIST = "Then call TaskList and reply with its result. Do nothing else."

async function main(): Promise<number> {
  const checks: Check[] = []
  const seeded = await turn(
    `Use TaskCreate three times for tasks "Alpha", "Beta" and "Gamma" (each description equal to its subject). Then use TaskUpdate so Gamma is blocked by Alpha (addBlockedBy), Alpha is in_progress and Beta is completed. ${LIST}`,
    listA,
  )
  checks.push(check("seed: three tasks with pending, in_progress, completed and a dependency", seeded.listed.length === 3, seeded.listed))

  const compacted = await turn("/compact", listA, { resume: seeded.sessionId })
  checks.push(check("manual /compact ran", compacted.compacted, compacted.errors))

  const afterCompact = await turn(`${LIST}`, listA, { resume: seeded.sessionId })
  checks.push(check("after /compact the same session lists the same tasks", sameTasks(seeded.listed, afterCompact.listed), afterCompact.listed))

  const freshSession = await turn(`${LIST}`, listA)
  checks.push(check("a new session on the same list id (Kanna /clear, restart) lists the same tasks", sameTasks(seeded.listed, freshSession.listed), freshSession.listed))

  const forked = await turn(`${LIST}`, listA, { resume: seeded.sessionId, fork: true })
  checks.push(check("a forked session on the same list id lists the same tasks", sameTasks(seeded.listed, forked.listed), forked.listed))

  await turn("Use TaskUpdate to mark Alpha completed. Do nothing else.", listA)
  const crossProcess = await turn(`${LIST}`, listA, { resume: seeded.sessionId })
  checks.push(check("an update from another process is visible to the first session", crossProcess.listed.find((task) => task.subject === "Alpha")?.status === "completed", crossProcess.listed))

  const isolated = await turn(`Call TaskList and reply with its result. Do nothing else.`, listB)
  checks.push(check("a different list id sees none of these tasks", isolated.listed.length === 0, isolated.listed))

  await Promise.all([listA, listB].map((listId) => rm(join(homedir(), ".claude", "tasks", listId), { recursive: true, force: true })))
  console.log(JSON.stringify({ runTag, checks }, null, 2))
  return checks.every((entry) => entry.ok) ? 0 : 1
}

process.exit(await main())
