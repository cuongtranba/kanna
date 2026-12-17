import { Client } from "@modelcontextprotocol/sdk/client/index.js"
import { InMemoryTransport } from "@modelcontextprotocol/sdk/inMemory.js"
import { expect, test } from "vite-plus/test"
import { isRecord } from "#shared/errors.ts"
import { isJsonArray, isJsonObject, objectField, parseJsonObject, stringField, type JsonObject, type JsonValue } from "#shared/json.ts"
import { AGENT_TOOLS_MCP_PATH, AgentToolsBridge } from "#server/agent-tools-bridge.ts"
import { buildKannaMcpTools, createKannaMcpServer } from "#server/kanna-mcp.ts"
import { PeerMessenger } from "#server/peer-messaging/peer-messenger.ts"
import { createCodexKannaTools } from "#server/peer-messaging/peer-tools.ts"
import { waitFor } from "#server/test-helpers/wait-for.ts"
import { answerEvents } from "#server/test-helpers/fake-openai.ts"
import { harnessLifecycle, type ChatGptHarness } from "#server/test-helpers/chatgpt-harness.ts"
import { runChatGptCli } from "#server/chatgpt/chatgpt-cli.ts"
import { createChatGptCodexTools } from "#server/chatgpt/chatgpt-tools.ts"

const harnesses = harnessLifecycle()
const PEER_TOOLS = ["list_peer_chats", "send_chat_message", "wait_for_chat_message"]

function idleMessenger(): PeerMessenger {
  return new PeerMessenger({
    listChats: () => [],
    getChat: () => null,
    activeStatuses: () => new Map(),
    queuedMessages: () => [],
    globalInbound: () => "accept",
    enqueue: async () => "queued-1",
    startNextQueued: async () => {},
    injectMidTurn: async () => false,
    after: (_delayMs, run) => {
      queueMicrotask(run)
      return () => {}
    },
    now: () => 0,
    newId: () => "id-1",
  })
}

function openBridge(h: ChatGptHarness): (method: string, params?: JsonObject) => Promise<JsonObject> {
  const bridge = new AgentToolsBridge(createCodexKannaTools(idleMessenger(), undefined, createChatGptCodexTools(h.advisor)))
  bridge.bindPort(4242)
  const headers = bridge.grant("chat-1", () => {})?.server.headers
  const first = headers !== undefined && isJsonArray(headers) ? headers[0] : undefined
  const token = (first !== undefined && isJsonObject(first) ? stringField(first, "value") : undefined) ?? ""
  const url = new URL(`http://127.0.0.1:4242${AGENT_TOOLS_MCP_PATH}`)
  return async (method, params = {}) => {
    const request = new Request(url, {
      method: "POST",
      headers: { "content-type": "application/json", authorization: token },
      body: JSON.stringify({ jsonrpc: "2.0", id: 1, method, params }),
    })
    const body: JsonValue = (await (await bridge.handle(request, url, "127.0.0.1", () => {}))?.json()) ?? null
    return body !== null && isJsonObject(body) ? objectField(body, "result") ?? {} : {}
  }
}

async function claudeClient(h: ChatGptHarness): Promise<Client> {
  const server = createKannaMcpServer({ projectId: "p1", localPath: h.dataDir, chatId: "chat-1", chatgpt: h.advisor })
  const [clientSide, serverSide] = InMemoryTransport.createLinkedPair()
  await server.instance.connect(serverSide)
  const client = new Client({ name: "test-claude", version: "1" })
  await client.connect(clientSide)
  return client
}

function textOf(result: object): string {
  const first = "content" in result && Array.isArray(result.content) ? result.content[0] : null
  return isRecord(first) && typeof first.text === "string" ? first.text : ""
}

test("Codex and Antigravity discover chatgpt_ask over MCP and a completed answer carries text, model, usage and an exact plan-usage request", async () => {
  const h = await harnesses.start({ responses: { kind: "events", events: answerEvents("Looks ", "good.") } })
  await h.signIn()
  const call = openBridge(h)

  await call("initialize", { protocolVersion: "2025-06-18" })
  const listed = await call("tools/list")
  const answered = await call("tools/call", { name: "chatgpt_ask", arguments: { prompt: "Review this plan" } })

  expect(listed.tools).toMatchObject([...PEER_TOOLS, "chatgpt_ask", "chatgpt_list_models"].map((name) => ({ name })))
  expect(answered.isError).toBe(false)
  expect(parseJsonObject(textOf(answered))).toEqual({
    status: "completed",
    model: "gpt-test-1",
    output_text: "Looks good.",
    usage: { input_tokens: 11, output_tokens: 7, total_tokens: 18 },
    response_id: "resp_fake_1",
  })
  const request = h.fake.requestsTo("/v1/responses")[0]
  const accessToken = (await h.authState()).profiles[0]?.accessToken
  expect(request?.headers.authorization).toBe(`Bearer ${accessToken}`)
  expect(parseJsonObject(request?.body ?? "")).toEqual({
    model: "gpt-test-1",
    input: [{ role: "user", content: [{ type: "input_text", text: "Review this plan" }] }],
    store: false,
    stream: true,
  })
})

test("Claude discovers and calls chatgpt_list_models and chatgpt_ask through the in-process MCP server", async () => {
  const h = await harnesses.start({ responses: { kind: "events", events: answerEvents("Fine.") } })
  await h.signIn()
  const client = await claudeClient(h)

  const listed = (await client.listTools()).tools.map((tool) => tool.name)
  const models = await client.callTool({ name: "chatgpt_list_models", arguments: {} })
  const answered = await client.callTool({ name: "chatgpt_ask", arguments: { prompt: "Second opinion?", model: "gpt-test-1" } })
  await client.close()

  expect(listed).toContain("chatgpt_ask")
  expect(parseJsonObject(textOf(models))).toEqual({
    status: "ok",
    models: [{ slug: "gpt-test-1", display_name: "GPT Test 1" }],
  })
  expect(parseJsonObject(textOf(answered))).toMatchObject({ status: "completed", output_text: "Fine." })
})

test("cancelling a Claude tool call closes the request to OpenAI", async () => {
  const h = await harnesses.start({ responses: { kind: "events", events: [{ type: "response.output_text.delta", delta: "..." }], hang: true } })
  await h.signIn()
  const client = await claudeClient(h)
  const controller = new AbortController()

  const pending = client.callTool({ name: "chatgpt_ask", arguments: { prompt: "slow", model: "gpt-test-1" } }, undefined, { signal: controller.signal })
  const settled = pending.then(() => "answered", () => "cancelled")
  await waitFor(() => h.fake.requestsTo("/v1/responses").length === 1, 5000, "the inference request")
  controller.abort()

  expect(await settled).toBe("cancelled")
  await waitFor(() => h.fake.abortedResponses() === 1, 5000, "the closed request")
  await client.close()
})

test("malformed chatgpt_ask arguments are rejected as Invalid arguments before any request", async () => {
  const h = await harnesses.start()
  await h.signIn()
  const call = openBridge(h)

  const rejected = await call("tools/call", { name: "chatgpt_ask", arguments: { prompt: "" } })

  expect(rejected.isError).toBe(true)
  expect(textOf(rejected)).toMatch(/^Invalid arguments:/)
  expect(h.fake.requestsTo("/v1/responses")).toEqual([])
})

test("without a sign-in no chatgpt tool is offered and the existing tool lists are unchanged, until a sign-in adds them", async () => {
  const h = await harnesses.start()
  const claudeNames = (withAdvisor: boolean) =>
    buildKannaMcpTools({ projectId: "p1", localPath: h.dataDir, chatId: "chat-1", ...(withAdvisor ? { chatgpt: h.advisor } : {}) }).map((tool) => tool.name)
  const codexNames = () => createCodexKannaTools(idleMessenger(), undefined, createChatGptCodexTools(h.advisor)).specs.map((spec) => spec.name)
  const baseline = claudeNames(false)

  expect(claudeNames(true)).toEqual(baseline)
  expect(codexNames()).toEqual(PEER_TOOLS)

  await h.signIn()

  const signedIn = claudeNames(true)
  expect(signedIn.filter((name) => !name.startsWith("chatgpt_"))).toEqual(baseline)
  expect(signedIn).toEqual(expect.arrayContaining(["chatgpt_ask", "chatgpt_list_models"]))
  expect(codexNames()).toEqual([...PEER_TOOLS, "chatgpt_ask", "chatgpt_list_models"])
})

test("no access, refresh or ID token appears in any tool list, tool result, provider error or status output", async () => {
  const h = await harnesses.start({ responses: { kind: "events", events: answerEvents("Fine.") } })
  await h.signIn()
  const profile = (await h.authState()).profiles[0]
  const secrets = [profile?.accessToken ?? "", profile?.refreshToken ?? "", profile?.idToken ?? ""]
  const call = openBridge(h)
  const seen: string[] = [JSON.stringify(await call("tools/list"))]
  seen.push(textOf(await call("tools/call", { name: "chatgpt_ask", arguments: { prompt: "ok?" } })))
  seen.push(textOf(await call("tools/call", { name: "chatgpt_list_models", arguments: {} })))
  h.fake.behavior.responses = {
    kind: "http",
    status: 400,
    body: { error: { code: "invalid_request", message: `rejected ${secrets[0]} and ${secrets[2]}` } },
  }
  const failed = textOf(await call("tools/call", { name: "chatgpt_ask", arguments: { prompt: "again", model: "gpt-test-1" } }))
  seen.push(failed)
  await runChatGptCli(["status"], { advisor: h.advisor, openUrl: () => {}, log: (line) => seen.push(line), warn: (line) => seen.push(line) })

  expect(failed).toContain("[redacted]")
  for (const secret of secrets) expect(seen.join("\n")).not.toContain(secret)
})
