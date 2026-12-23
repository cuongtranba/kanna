import { afterEach, describe, expect, test } from "vite-plus/test"
import { mkdtemp, rm } from "node:fs/promises"
import { tmpdir } from "node:os"
import path from "node:path"
import { Client, StreamableHTTPClientTransport } from "@modelcontextprotocol/client"
import { isJsonArray, isJsonObject, safeJsonParse, type JsonObject } from "#shared/json.ts"
import { startOfflineServer } from "#server/test-helpers/offline-server.ts"
import { failingClaudeSession } from "#server/test-helpers/failing-claude-session.ts"
import { finishingClaudeSession } from "#server/test-helpers/finishing-claude-session.ts"
import { hangingClaudeSession } from "#server/test-helpers/hanging-claude-session.ts"
import { parkingClaudeSession } from "#server/test-helpers/parking-claude-session.ts"

const PASSWORD = "secret"
const TEST_TIMEOUT_MS = 30_000
const WAIT_SECONDS = 20

type StartSession = NonNullable<Parameters<typeof startOfflineServer>[0]>["agentOverrides"]

interface Harness {
  chatId: string
  call: (name: string, args: JsonObject) => Promise<JsonObject>
}

const stops: Array<() => Promise<void>> = []

afterEach(async () => {
  while (stops.length > 0) await stops.pop()?.()
})

async function start(agentOverrides: StartSession): Promise<Harness> {
  const dataDir = await mkdtemp(path.join(tmpdir(), "kanna-operations-data-"))
  const projectDir = await mkdtemp(path.join(tmpdir(), "kanna-operations-project-"))
  const server = await startOfflineServer({ dataDir, port: 0, strictPort: false, password: PASSWORD, trustProxy: false, discoverProjects: () => [], agentOverrides })
  const client = new Client({ name: "operations-test", version: "1.0.0" }, { versionNegotiation: { mode: "auto" } })
  await client.connect(
    new StreamableHTTPClientTransport(new URL(`http://127.0.0.1:${server.port}/mcp`), { requestInit: { headers: { Authorization: `Bearer ${PASSWORD}` } } }),
  )
  stops.push(async () => {
    await client.close()
    await server.stop()
    await rm(dataDir, { recursive: true, force: true })
    await rm(projectDir, { recursive: true, force: true })
  })
  const call = async (name: string, args: JsonObject): Promise<JsonObject> => {
    const result = await client.callTool({ name, arguments: args })
    const first = result.content[0]
    const parsed = first !== undefined && first.type === "text" ? safeJsonParse(first.text) : null
    if (parsed === null || !isJsonObject(parsed)) throw new Error(`${name} did not answer with a JSON object: ${JSON.stringify(result.content)}`)
    return parsed
  }
  const projectId = (await server.store.openProject(projectDir, "Project")).id
  const created = await call("create_chat", { projectId })
  const chatId = typeof created.chatId === "string" ? created.chatId : ""
  return { chatId, call }
}

function operationIdIn(reply: JsonObject): string {
  if (typeof reply.operationId !== "string") throw new Error(`no operationId in ${JSON.stringify(reply)}`)
  return reply.operationId
}

describe("remote MCP operations", () => {
  test("send_message returns an operationId and get_operation reports it completed once the turn finishes", async () => {
    const { chatId, call } = await start({ startClaudeSession: finishingClaudeSession() })

    const sent = await call("send_message", { chatId, content: "hello" })

    expect(await call("get_operation", { operationId: operationIdIn(sent) })).toMatchObject({ chatId, status: "completed" })
  }, TEST_TIMEOUT_MS)

  test("a retried send_message with the same idempotencyKey returns the original operationId", async () => {
    const { chatId, call } = await start({ startClaudeSession: finishingClaudeSession() })

    const first = await call("send_message", { chatId, content: "hello", idempotencyKey: "request-1", wait: false })
    const retry = await call("send_message", { chatId, content: "hello", idempotencyKey: "request-1", wait: false })

    expect(operationIdIn(retry)).toBe(operationIdIn(first))
  }, TEST_TIMEOUT_MS)

  test("wait_for_operation returns input_required with the pending tool requests of a parked question", async () => {
    const parking = parkingClaudeSession()
    const { chatId, call } = await start({ startClaudeSession: parking.start })

    const sent = await call("send_message", { chatId, content: "ask me something", wait: false })
    const waited = await call("wait_for_operation", { operationId: operationIdIn(sent), timeoutSeconds: WAIT_SECONDS })

    expect(waited.status).toBe("input_required")
    expect(isJsonArray(waited.pendingToolRequests) ? waited.pendingToolRequests.length : 0).toBe(1)
    parking.crash()
  }, TEST_TIMEOUT_MS)

  test("cancel_operation on a queued operation removes only its message and leaves the running operation running", async () => {
    const { chatId, call } = await start({ startClaudeSession: hangingClaudeSession() })
    const running = operationIdIn(await call("send_message", { chatId, content: "long work", wait: false }))
    const queued = await call("send_message", { chatId, content: "later work", wait: false })

    const cancelled = await call("cancel_operation", { operationId: operationIdIn(queued) })

    expect(cancelled.status).toBe("cancelled")
    expect(await call("get_operation", { operationId: running })).toMatchObject({ status: "working" })
    expect((await call("get_chat", { chatId })).queuedMessages).toEqual([])
  }, TEST_TIMEOUT_MS)

  test("cancel_operation ends the running operation as cancelled and the chat going idle does not hide it", async () => {
    const { chatId, call } = await start({ startClaudeSession: hangingClaudeSession() })
    const operationId = operationIdIn(await call("send_message", { chatId, content: "long work", wait: false }))

    const cancelled = await call("cancel_operation", { operationId })

    expect(cancelled).toMatchObject({ status: "cancelled", reason: "interrupted" })
    expect(await call("wait_for_operation", { operationId, timeoutSeconds: WAIT_SECONDS })).toMatchObject({ status: "cancelled", timedOut: false })
  }, TEST_TIMEOUT_MS)

  test("a turn that crashes is reported as failed", async () => {
    const { chatId, call } = await start({ startClaudeSession: failingClaudeSession() })
    const operationId = operationIdIn(await call("send_message", { chatId, content: "hello", wait: false }))

    const waited = await call("wait_for_operation", { operationId, timeoutSeconds: WAIT_SECONDS })

    expect(waited).toMatchObject({ status: "failed", reason: "turn_failed" })
  }, TEST_TIMEOUT_MS)
})
