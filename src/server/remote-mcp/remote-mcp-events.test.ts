import { afterAll, afterEach, beforeAll, describe, expect, test } from "vite-plus/test"
import { createHmac } from "node:crypto"
import { mkdtemp, rm } from "node:fs/promises"
import { tmpdir } from "node:os"
import path from "node:path"
import { isJsonArray, isJsonObject, numberField, objectField, safeJsonParse, stringField, type JsonObject } from "#shared/json.ts"
import { startOfflineServer } from "#server/test-helpers/offline-server.ts"
import { finishingClaudeSession } from "#server/test-helpers/finishing-claude-session.ts"
import { parkingClaudeSession } from "#server/test-helpers/parking-claude-session.ts"
import { waitFor } from "#server/test-helpers/wait-for.ts"
import { allowlistedEgressPolicy, createWebhookEgress } from "#server/remote-mcp/webhook-egress.adapter.ts"
import { Client, StreamableHTTPClientTransport } from "@modelcontextprotocol/client"
import { EventsClientExtension, type EventSubscription } from "@modelcontextprotocol/client/ext/events"
import { toError } from "#shared/errors.ts"
import { createMcpHandler, McpServer, type AuthInfo } from "@modelcontextprotocol/server"
import { InMemoryWebhookSubscriptionStore } from "@modelcontextprotocol/server/ext/events"
import { createBusEnvelope } from "#shared/service-bus/envelope.ts"
import { namedBusSubject } from "#shared/service-bus/subjects.ts"
import { createRemoteMcpEvents } from "#server/remote-mcp/remote-mcp-events.ts"

const PASSWORD = "secret"
const TEST_TIMEOUT_MS = 30_000
const DELIVERY_DEADLINE_MS = 15_000
const RECEIVER_HOST = "receiver.test"
const SECRET = `whsec_${Buffer.alloc(32, 7).toString("base64")}`
const EVENTS_EXTENSION = "io.modelcontextprotocol/events"
const OPERATION_EVENT = "kanna.operation.updated"
const CHAT_EVENT = "kanna.chat.updated"
const CHECK_INTERVAL_MS = 100
const CALLBACK_ENDPOINT_ERROR = -32027
const NOT_FOUND_ERROR = -32023

type StartSession = NonNullable<Parameters<typeof startOfflineServer>[0]>["agentOverrides"]

interface Received {
  path: string
  headers: Headers
  body: string
  json: JsonObject | null
}

type Responder = (request: Received, eventsSeen: number) => Response

interface Responders {
  verification: Map<string, Responder>
  event: Map<string, Responder>
}

interface Receiver {
  port: number
  requests: Received[]
  respond: Responders
  events: (path: string) => Received[]
  verifications: () => Received[]
  stop: () => Promise<void>
}

interface Certificate {
  cert: string
  key: string
}

interface RpcReply {
  result: JsonObject | null
  error: { code: number; message: string; data: JsonObject | null } | null
}

interface Harness {
  port: number
  call: (tool: string, args: JsonObject) => Promise<JsonObject>
  rpc: (method: string, params: JsonObject) => Promise<RpcReply>
  subscribe: (name: string, args: JsonObject, url: string, extra?: JsonObject) => Promise<RpcReply>
  unsubscribe: (name: string, args: JsonObject, url: string) => Promise<RpcReply>
  newChat: () => Promise<string>
  stop: () => Promise<void>
}

let certificate: Certificate
let certificateDir = ""
const stops: Array<() => Promise<void>> = []

beforeAll(async () => {
  certificateDir = await mkdtemp(path.join(tmpdir(), "kanna-events-cert-"))
  const keyFile = path.join(certificateDir, "key.pem")
  const certFile = path.join(certificateDir, "cert.pem")
  const generation = Bun.spawn(
    ["openssl", "req", "-x509", "-newkey", "rsa:2048", "-nodes", "-keyout", keyFile, "-out", certFile, "-days", "2", "-subj", `/CN=${RECEIVER_HOST}`, "-addext", `subjectAltName=DNS:${RECEIVER_HOST},IP:127.0.0.1`],
    { stdin: "ignore", stdout: "ignore", stderr: "pipe", env: { PATH: Bun.env.PATH ?? "", GIT_TERMINAL_PROMPT: "0" } },
  )
  if ((await generation.exited) !== 0) throw new Error(`openssl failed: ${await new Response(generation.stderr).text()}`)
  certificate = { cert: await Bun.file(certFile).text(), key: await Bun.file(keyFile).text() }
}, TEST_TIMEOUT_MS)

afterAll(async () => {
  await rm(certificateDir, { recursive: true, force: true })
})

afterEach(async () => {
  while (stops.length > 0) await stops.pop()?.()
})

function isVerification(request: Received): boolean {
  return request.json?.type === "verification"
}

function echoChallenge(request: Received): Response {
  return Response.json({ challenge: request.json?.challenge ?? "" })
}

function startReceiver(): Receiver {
  const requests: Received[] = []
  const respond: Responders = { verification: new Map(), event: new Map() }
  const eventsSeen = new Map<string, number>()
  const server = Bun.serve({
    port: 0,
    hostname: "127.0.0.1",
    tls: certificate,
    async fetch(req) {
      const body = await req.text()
      const parsed = safeJsonParse(body)
      const received: Received = { path: new URL(req.url).pathname, headers: req.headers, body, json: parsed !== null && isJsonObject(parsed) ? parsed : null }
      requests.push(received)
      if (isVerification(received)) return respond.verification.get(received.path)?.(received, 0) ?? echoChallenge(received)
      const seen = (eventsSeen.get(received.path) ?? 0) + 1
      eventsSeen.set(received.path, seen)
      return respond.event.get(received.path)?.(received, seen) ?? new Response("ok")
    },
  })
  const receiver: Receiver = {
    port: server.port ?? 0,
    requests,
    respond,
    events: (requestPath) => requests.filter((request) => request.path === requestPath && !isVerification(request)),
    verifications: () => requests.filter(isVerification),
    stop: async () => {
      await server.stop(true)
    },
  }
  stops.push(receiver.stop)
  return receiver
}

function callbackUrl(receiver: Receiver, requestPath: string): string {
  return `https://${RECEIVER_HOST}:${receiver.port}${requestPath}`
}

function replyOf(text: string): RpcReply {
  const data = text.startsWith("event:") ? (text.split("\n").find((line) => line.startsWith("data:")) ?? "").slice("data:".length) : text
  const parsed = safeJsonParse(data)
  if (parsed === null || !isJsonObject(parsed)) throw new Error(`not a JSON-RPC reply: ${text}`)
  const error = objectField(parsed, "error")
  return {
    result: objectField(parsed, "result"),
    error: error === null ? null : { code: numberField(error, "code") ?? 0, message: stringField(error, "message") ?? "", data: objectField(error, "data") },
  }
}

async function postRaw(port: number, body: JsonObject, headers: Record<string, string>): Promise<RpcReply> {
  const response = await fetch(`http://127.0.0.1:${port}/mcp`, {
    method: "POST",
    headers: { authorization: `Bearer ${PASSWORD}`, "content-type": "application/json", accept: "application/json, text/event-stream", ...headers },
    body: JSON.stringify(body),
  })
  return replyOf(await response.text())
}

async function startServer(options: { dataDir: string; agentOverrides?: StartSession; retryDelaysMs?: readonly number[]; receiver: Receiver }): Promise<Harness> {
  const egress = createWebhookEgress(
    allowlistedEgressPolicy({
      resolve: async (hostname) => (hostname === RECEIVER_HOST ? ["127.0.0.1"] : [hostname]),
      allowed: { [RECEIVER_HOST]: ["127.0.0.1"] },
      ca: certificate.cert,
    }),
  )
  const server = await startOfflineServer({
    dataDir: options.dataDir,
    port: 0,
    strictPort: false,
    password: PASSWORD,
    trustProxy: false,
    discoverProjects: () => [],
    agentOverrides: options.agentOverrides,
    remoteMcpOverrides: { webhookEgress: egress, webhookRetryDelaysMs: options.retryDelaysMs ?? [50, 50], eventCheckIntervalMs: CHECK_INTERVAL_MS },
  })
  const port = server.port
  let nextId = 0
  const rpc = (method: string, params: JsonObject) => {
    nextId += 1
    return postRaw(
      port,
      { jsonrpc: "2.0", id: nextId, method, params: { ...params, _meta: { "io.modelcontextprotocol/protocolVersion": "2026-07-28", "io.modelcontextprotocol/clientInfo": { name: "events-test", version: "1" }, "io.modelcontextprotocol/clientCapabilities": {} } } },
      { "mcp-method": method, "mcp-protocol-version": "2026-07-28", ...(typeof params.name === "string" ? { "mcp-name": params.name } : {}) },
    )
  }
  const call = async (tool: string, args: JsonObject): Promise<JsonObject> => {
    const reply = await rpc("tools/call", { name: tool, arguments: args })
    const content = reply.result !== null && isJsonArray(reply.result.content) ? reply.result.content[0] : undefined
    const parsed = content !== undefined && isJsonObject(content) && typeof content.text === "string" ? safeJsonParse(content.text) : null
    if (parsed === null || !isJsonObject(parsed)) throw new Error(`${tool} did not answer with a JSON object: ${JSON.stringify(reply)}`)
    return parsed
  }
  const projectDir = await mkdtemp(path.join(tmpdir(), "kanna-events-project-"))
  const projectId = (await server.store.openProject(projectDir, "Project")).id
  const harness: Harness = {
    port,
    call,
    rpc,
    subscribe: (name, args, url, extra = {}) => rpc("events/subscribe", { name, arguments: args, delivery: { mode: "webhook", url, secret: SECRET }, ...extra }),
    unsubscribe: (name, args, url) => rpc("events/unsubscribe", { name, arguments: args, delivery: { url } }),
    newChat: async () => {
      const created = await call("create_chat", { projectId })
      return typeof created.chatId === "string" ? created.chatId : ""
    },
    stop: async () => {
      await server.stop()
      await rm(projectDir, { recursive: true, force: true })
    },
  }
  stops.push(harness.stop)
  return harness
}

async function freshDataDir(): Promise<string> {
  const dataDir = await mkdtemp(path.join(tmpdir(), "kanna-events-data-"))
  stops.push(() => rm(dataDir, { recursive: true, force: true }))
  return dataDir
}

function operationIdOf(reply: JsonObject): string {
  if (typeof reply.operationId !== "string") throw new Error(`no operationId in ${JSON.stringify(reply)}`)
  return reply.operationId
}

function subscriptionIdOf(reply: RpcReply): string {
  if (typeof reply.result?.id !== "string") throw new Error(`subscribe failed: ${JSON.stringify(reply)}`)
  return reply.result.id
}

function dataOf(request: Received): JsonObject {
  const data = request.json?.data
  return data !== undefined && isJsonObject(data) ? data : {}
}

function isSignedWith(request: Received, secret: string): boolean {
  const id = request.headers.get("webhook-id") ?? ""
  const timestamp = request.headers.get("webhook-timestamp") ?? ""
  const key = Buffer.from(secret.slice("whsec_".length), "base64")
  const expected = `v1,${createHmac("sha256", key).update(`${id}.${timestamp}.${request.body}`).digest("base64")}`
  return (request.headers.get("webhook-signature") ?? "").split(" ").includes(expected)
}

async function eventsClient(port: number): Promise<EventsClientExtension> {
  const events = new EventsClientExtension({ pollIntervalFloorMs: CHECK_INTERVAL_MS })
  const client = new Client({ name: "events-client", version: "1.0.0" }, { versionNegotiation: { mode: "auto" }, extensions: [events] })
  await client.connect(new StreamableHTTPClientTransport(new URL(`http://127.0.0.1:${port}/mcp`), { requestInit: { headers: { Authorization: `Bearer ${PASSWORD}` } } }))
  stops.push(() => client.close())
  return events
}

function follow(subscription: EventSubscription): string[] {
  const statuses: string[] = []
  const read = async () => {
    for await (const event of subscription) statuses.push(typeof event.data.status === "string" ? event.data.status : "")
  }
  void read().catch((error) => statuses.push(`error: ${toError(error).message}`))
  stops.push(() => subscription.cancel())
  return statuses
}

async function eventWith(receiver: Receiver, requestPath: string, status: string): Promise<Received> {
  const find = () => receiver.events(requestPath).find((request) => dataOf(request).status === status)
  await waitFor(() => find() !== undefined, DELIVERY_DEADLINE_MS, `a ${status} event at ${requestPath}`)
  const found = find()
  if (found === undefined) throw new Error("unreachable")
  return found
}

describe("remote MCP events over webhook", () => {
  test("server/discover advertises the events extension, a legacy initialize does not, and events/list offers every delivery mode for both events", async () => {
    const receiver = startReceiver()
    const harness = await startServer({ dataDir: await freshDataDir(), receiver })

    const initialized = await postRaw(
      harness.port,
      { jsonrpc: "2.0", id: 1, method: "initialize", params: { protocolVersion: "2025-03-26", capabilities: {}, clientInfo: { name: "raw", version: "1" } } },
      {},
    )
    const discovered = await harness.rpc("server/discover", {})
    const listed = await harness.rpc("events/list", {})

    const extensionsOf = (reply: RpcReply) => {
      const capabilities = reply.result?.capabilities
      const extensions = capabilities !== undefined && isJsonObject(capabilities) ? capabilities.extensions : undefined
      return extensions !== undefined && isJsonObject(extensions) ? Object.keys(extensions) : []
    }
    expect(extensionsOf(discovered)).toContain(EVENTS_EXTENSION)
    expect(extensionsOf(initialized)).not.toContain(EVENTS_EXTENSION)
    const events = listed.result?.events ?? null
    const listing = events !== null && isJsonArray(events) ? events.map((event) => (isJsonObject(event) ? [event.name, event.delivery] : null)) : []
    expect(listing).toEqual([
      [OPERATION_EVENT, ["poll", "push", "webhook"]],
      [CHAT_EVENT, ["poll", "push", "webhook"]],
    ])
  }, TEST_TIMEOUT_MS)

  test("an operation subscription delivers input_required for a parked question and then cancelled, each correctly signed", async () => {
    const receiver = startReceiver()
    const parking = parkingClaudeSession()
    const harness = await startServer({ dataDir: await freshDataDir(), agentOverrides: { startClaudeSession: parking.start }, receiver })
    const chatId = await harness.newChat()
    const operationId = operationIdOf(await harness.call("send_message", { chatId, content: "ask me something", wait: false }))

    const subscriptionId = subscriptionIdOf(await harness.subscribe(OPERATION_EVENT, { operationId }, callbackUrl(receiver, "/hook")))
    const needsInput = await eventWith(receiver, "/hook", "input_required")
    await harness.call("cancel_operation", { operationId })
    const cancelled = await eventWith(receiver, "/hook", "cancelled")

    for (const request of [needsInput, cancelled]) {
      expect(isSignedWith(request, SECRET)).toBe(true)
      expect(request.headers.get("webhook-id")).toMatch(/\S/)
      expect(typeof request.json?.eventId).toBe("string")
      expect(request.headers.get("x-mcp-subscription-id")).toBe(subscriptionId)
      expect(dataOf(request)).toMatchObject({ operationId, chatId })
    }
    parking.crash()
  }, TEST_TIMEOUT_MS)

  test("subscribing to an operation that already completed delivers its completed state exactly once", async () => {
    const receiver = startReceiver()
    const harness = await startServer({ dataDir: await freshDataDir(), agentOverrides: { startClaudeSession: finishingClaudeSession() }, receiver })
    const chatId = await harness.newChat()
    const operationId = operationIdOf(await harness.call("send_message", { chatId, content: "hello" }))
    await harness.subscribe(OPERATION_EVENT, { operationId }, callbackUrl(receiver, "/hook"))
    await eventWith(receiver, "/hook", "completed")

    await harness.subscribe(OPERATION_EVENT, { operationId }, callbackUrl(receiver, "/hook"))
    await harness.subscribe(OPERATION_EVENT, { operationId }, callbackUrl(receiver, "/control"))
    await eventWith(receiver, "/control", "completed")

    expect(receiver.events("/hook")).toHaveLength(1)
  }, TEST_TIMEOUT_MS)

  test("a chat subscription for one chat receives that chat's turn and nothing from another chat", async () => {
    const receiver = startReceiver()
    const harness = await startServer({ dataDir: await freshDataDir(), agentOverrides: { startClaudeSession: finishingClaudeSession() }, receiver })
    const chatA = await harness.newChat()
    const chatB = await harness.newChat()
    await harness.subscribe(CHAT_EVENT, { chatId: chatA }, callbackUrl(receiver, "/hook"))
    await harness.subscribe(CHAT_EVENT, {}, callbackUrl(receiver, "/control"))

    await harness.call("send_message", { chatId: chatB, content: "other chat" })
    await eventWith(receiver, "/control", "completed")
    await harness.call("send_message", { chatId: chatA, content: "this chat" })
    await eventWith(receiver, "/hook", "completed")

    const seen = receiver.events("/hook").map((request) => dataOf(request).chatId)
    expect(seen.length).toBeGreaterThan(0)
    expect(seen.every((id) => id === chatA)).toBe(true)
    expect(receiver.events("/control").some((request) => dataOf(request).chatId === chatB)).toBe(true)
  }, TEST_TIMEOUT_MS)

  test("a callback address that is not public is refused without any request reaching the receiver", async () => {
    const receiver = startReceiver()
    const harness = await startServer({ dataDir: await freshDataDir(), receiver })
    const chatId = await harness.newChat()

    const refused = await harness.subscribe(CHAT_EVENT, { chatId }, `https://127.0.0.1:${receiver.port}/hook`)
    await harness.subscribe(CHAT_EVENT, { chatId }, callbackUrl(receiver, "/hook"))

    expect(refused.error).toMatchObject({ code: CALLBACK_ENDPOINT_ERROR, data: { reason: "connection_refused" } })
    expect(receiver.requests.map((request) => request.json?.type)).toEqual(["verification"])
  }, TEST_TIMEOUT_MS)

  test("a callback that echoes the wrong challenge is refused as challenge_failed", async () => {
    const receiver = startReceiver()
    receiver.respond.verification.set("/wrong", () => Response.json({ challenge: "not-the-challenge" }))
    const harness = await startServer({ dataDir: await freshDataDir(), receiver })

    const refused = await harness.subscribe(CHAT_EVENT, {}, callbackUrl(receiver, "/wrong"))

    expect(refused.error).toMatchObject({ code: CALLBACK_ENDPOINT_ERROR, data: { reason: "challenge_failed" } })
  }, TEST_TIMEOUT_MS)

  test("a 503 is retried with the same webhook-id and a fresh timestamp and signature", async () => {
    const receiver = startReceiver()
    receiver.respond.event.set("/flaky", (_request, eventsSeen) => (eventsSeen === 1 ? new Response("busy", { status: 503 }) : new Response("ok")))
    const harness = await startServer({ dataDir: await freshDataDir(), agentOverrides: { startClaudeSession: finishingClaudeSession() }, retryDelaysMs: [1100], receiver })
    const chatId = await harness.newChat()
    const operationId = operationIdOf(await harness.call("send_message", { chatId, content: "hello" }))

    await harness.subscribe(OPERATION_EVENT, { operationId }, callbackUrl(receiver, "/flaky"))
    await waitFor(() => receiver.events("/flaky").length >= 2, DELIVERY_DEADLINE_MS, "the retried delivery")

    const [first, second] = receiver.events("/flaky")
    expect(second?.headers.get("webhook-id")).toBe(first?.headers.get("webhook-id"))
    expect(second?.headers.get("webhook-timestamp")).not.toBe(first?.headers.get("webhook-timestamp"))
    expect(second !== undefined && isSignedWith(second, SECRET)).toBe(true)
  }, TEST_TIMEOUT_MS)

  test("after a server restart on the same data directory a stored subscription keeps delivering without a new verification", async () => {
    const receiver = startReceiver()
    const dataDir = await freshDataDir()
    const first = await startServer({ dataDir, agentOverrides: { startClaudeSession: finishingClaudeSession() }, receiver })
    const chatId = await first.newChat()
    await first.subscribe(CHAT_EVENT, { chatId }, callbackUrl(receiver, "/hook"))
    await first.stop()
    stops.splice(stops.indexOf(first.stop), 1)

    const second = await startServer({ dataDir, agentOverrides: { startClaudeSession: finishingClaudeSession() }, receiver })
    await second.call("send_message", { chatId, content: "after the restart" })
    const completed = await eventWith(receiver, "/hook", "completed")

    expect(isSignedWith(completed, SECRET)).toBe(true)
    expect(receiver.verifications()).toHaveLength(1)
  }, TEST_TIMEOUT_MS)

  test("after a server restart a stored operation subscription delivers the operation's next state without the client subscribing again", async () => {
    const receiver = startReceiver()
    const dataDir = await freshDataDir()
    const parking = parkingClaudeSession()
    const first = await startServer({ dataDir, agentOverrides: { startClaudeSession: parking.start }, receiver })
    const chatId = await first.newChat()
    const operationId = operationIdOf(await first.call("send_message", { chatId, content: "ask me something", wait: false }))
    await first.subscribe(OPERATION_EVENT, { operationId }, callbackUrl(receiver, "/hook"))
    await eventWith(receiver, "/hook", "input_required")
    parking.crash()
    await first.stop()
    stops.splice(stops.indexOf(first.stop), 1)

    const second = await startServer({ dataDir, agentOverrides: { startClaudeSession: finishingClaudeSession() }, receiver })
    await second.call("cancel_operation", { operationId })
    const isLaterState = (request: Received) => dataOf(request).status !== "input_required"
    await waitFor(() => receiver.events("/hook").some(isLaterState), DELIVERY_DEADLINE_MS, "a state delivered after the restart")

    const later = receiver.events("/hook").find(isLaterState)
    expect(later !== undefined && isSignedWith(later, SECRET)).toBe(true)
    expect(later === undefined ? {} : dataOf(later)).toMatchObject({ operationId, chatId })
    expect(receiver.verifications()).toHaveLength(1)
  }, TEST_TIMEOUT_MS)

  test("unsubscribe answers an empty result, then notFound, and stops that subscription's deliveries", async () => {
    const receiver = startReceiver()
    const harness = await startServer({ dataDir: await freshDataDir(), agentOverrides: { startClaudeSession: finishingClaudeSession() }, receiver })
    const chatId = await harness.newChat()
    await harness.subscribe(CHAT_EVENT, {}, callbackUrl(receiver, "/hook"))
    await harness.subscribe(CHAT_EVENT, {}, callbackUrl(receiver, "/control"))

    const firstReply = await harness.unsubscribe(CHAT_EVENT, {}, callbackUrl(receiver, "/hook"))
    const secondReply = await harness.unsubscribe(CHAT_EVENT, {}, callbackUrl(receiver, "/hook"))
    await harness.call("send_message", { chatId, content: "hello" })
    await eventWith(receiver, "/control", "completed")

    const payloadKeys = (reply: RpcReply) => Object.keys(reply.result ?? { missing: true }).filter((key) => key !== "_meta" && key !== "resultType")
    expect(payloadKeys(firstReply)).toEqual([])
    expect(secondReply.error).toMatchObject({ code: NOT_FOUND_ERROR, data: { kind: "subscription" } })
    expect(receiver.events("/hook")).toEqual([])
  }, TEST_TIMEOUT_MS)
})

describe("remote MCP events over poll and push", () => {
  test("a poll subscription to an operation receives completed after its send_message turn finishes", async () => {
    const receiver = startReceiver()
    const harness = await startServer({ dataDir: await freshDataDir(), agentOverrides: { startClaudeSession: finishingClaudeSession() }, receiver })
    const chatId = await harness.newChat()
    const operationId = operationIdOf(await harness.call("send_message", { chatId, content: "hello", wait: false }))
    const events = await eventsClient(harness.port)

    const subscription = await events.subscribe({ name: OPERATION_EVENT, arguments: { operationId }, delivery: "poll" })
    const statuses = follow(subscription)
    await waitFor(() => statuses.includes("completed"), DELIVERY_DEADLINE_MS, "a polled completed event")

    expect(subscription.deliveryMode).toBe("poll")
    expect(statuses).toEqual(["completed"])
  }, TEST_TIMEOUT_MS)

  test("a push subscription to one chat receives working and then completed", async () => {
    const receiver = startReceiver()
    const harness = await startServer({ dataDir: await freshDataDir(), agentOverrides: { startClaudeSession: finishingClaudeSession() }, receiver })
    const chatId = await harness.newChat()
    const otherChatId = await harness.newChat()
    const events = await eventsClient(harness.port)

    const subscription = await events.subscribe({ name: CHAT_EVENT, arguments: { chatId }, delivery: "push" })
    const statuses = follow(subscription)
    await harness.call("send_message", { chatId: otherChatId, content: "other chat" })
    await harness.call("send_message", { chatId, content: "this chat" })
    await waitFor(() => statuses.includes("completed"), DELIVERY_DEADLINE_MS, "a pushed completed event")

    expect(subscription.deliveryMode).toBe("push")
    expect(statuses).toEqual(["working", "completed"])
  }, TEST_TIMEOUT_MS)
})

describe("remote MCP events per principal", () => {
  test("two bearer client ids polling the same chat arguments each receive every event", async () => {
    const events = createRemoteMcpEvents({
      egress: createWebhookEgress(),
      webhookStore: new InMemoryWebhookSubscriptionStore(),
      enabled: () => true,
      readOperation: () => null,
      knowsChat: () => true,
      checkIntervalMs: CHECK_INTERVAL_MS,
    })
    stops.push(async () => events.stop())
    const handler = createMcpHandler(() => new McpServer({ name: "kanna", version: "test" }, { extensions: [events.extension] }))
    stops.push(() => handler.close())
    const clientAs = async (clientId: string) => {
      const extension = new EventsClientExtension({ pollIntervalFloorMs: CHECK_INTERVAL_MS })
      const client = new Client({ name: clientId, version: "1.0.0" }, { versionNegotiation: { mode: "auto" }, extensions: [extension] })
      const authInfo: AuthInfo = { token: "", clientId, scopes: [] }
      await client.connect(new StreamableHTTPClientTransport(new URL("http://127.0.0.1/mcp"), { fetch: (input, init) => handler.fetch(new Request(input, init), { authInfo }) }))
      stops.push(() => client.close())
      return extension
    }
    const chatId = "chat-1"
    const [first, second] = await Promise.all([clientAs("client-a"), clientAs("client-b")])
    const firstStatuses = follow(await first.subscribe({ name: CHAT_EVENT, arguments: { chatId }, delivery: "poll" }))
    const secondStatuses = follow(await second.subscribe({ name: CHAT_EVENT, arguments: { chatId }, delivery: "poll" }))

    for (const name of ["turnStarted", "turnFinished"] as const) {
      events.handleEnvelope(createBusEnvelope({ subject: namedBusSubject(name), ts: Date.now(), source: { kind: "store", log: "test" }, direction: "internal", idempotencyKey: `${name}-1`, chatId, payload: {} }))
    }
    await waitFor(() => firstStatuses.includes("completed") && secondStatuses.includes("completed"), DELIVERY_DEADLINE_MS, "both principals' completed events")

    expect(firstStatuses).toEqual(["working", "completed"])
    expect(secondStatuses).toEqual(["working", "completed"])
  }, TEST_TIMEOUT_MS)
})
