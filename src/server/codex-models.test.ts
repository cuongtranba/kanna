import { expect, test } from "vite-plus/test"
import { EventEmitter } from "node:events"
import { PassThrough } from "node:stream"
import type { JsonObject, JsonValue } from "#shared/json.ts"
import { isJsonObject, safeJsonParse } from "#shared/json.ts"
import { fetchCodexModels, staticCodexModelCatalog } from "#server/codex-models.ts"
import { LiveModelCache, MODEL_LIST_TTL_MS } from "#server/live-model-list.ts"
import type { StdioProcess } from "#server/stdio-process.ts"

type Responder = (message: JsonObject, child: FakeAppServer) => void

class FakeAppServer extends EventEmitter implements StdioProcess {
  readonly stdin = new PassThrough()
  readonly stdout = new PassThrough()
  readonly stderr = new PassThrough()
  readonly methods: string[] = []
  readonly params: JsonValue[] = []
  killed = false

  constructor(respond: Responder) {
    super()
    let buffer = ""
    this.stdin.on("data", (chunk: Buffer) => {
      buffer += chunk.toString()
      const lines = buffer.split("\n")
      buffer = lines.pop() ?? ""
      for (const line of lines) {
        const message = safeJsonParse(line)
        if (!isJsonObject(message)) continue
        if (typeof message.method === "string") this.methods.push(message.method)
        this.params.push(message.params ?? null)
        respond(message, this)
      }
    })
  }

  kill() {
    this.killed = true
  }

  reply(id: JsonValue | undefined, result: JsonValue) {
    this.stdout.write(`${JSON.stringify({ id: id ?? null, result })}\n`)
  }
}

function model(id: string, displayName: string, extra: JsonObject = {}): JsonObject {
  return { id, model: id, displayName, description: "", hidden: false, isDefault: false, ...extra }
}

const TWO_PAGES: Responder = (message, child) => {
  if (message.method === "initialize") child.reply(message.id, { userAgent: "codex-test" })
  if (message.method !== "model/list") return
  const cursor = isJsonObject(message.params) ? message.params.cursor : null
  if (!cursor) {
    child.reply(message.id, {
      data: [model("gpt-5.6-sol", "GPT-5.6 Sol"), model("gpt-6-internal", "Internal", { hidden: true })],
      nextCursor: "page-2",
    })
    return
  }
  child.reply(message.id, {
    data: [model("gpt-6.3-astra", "GPT-6.3 Astra", { isDefault: true }), model("gpt-5.5", "GPT-5.5")],
    nextCursor: null,
  })
}

test("lists the visible app-server models across pages with the flagged default", async () => {
  const child = new FakeAppServer(TWO_PAGES)

  const catalog = await fetchCodexModels(() => child, "/tmp")

  expect(catalog).toEqual({
    models: [
      { id: "gpt-5.6-sol", label: "GPT-5.6 Sol" },
      { id: "gpt-6.3-astra", label: "GPT-6.3 Astra" },
      { id: "gpt-5.5", label: "GPT-5.5" },
    ],
    defaultModel: "gpt-6.3-astra",
  })
  expect(child.methods).toEqual(["initialize", "initialized", "model/list", "model/list"])
  expect(child.params.at(-1)).toEqual({ cursor: "page-2", includeHidden: false })
  expect(child.killed).toBe(true)
})

test("falls back to the static catalog when the app-server exits before answering", async () => {
  const child = new FakeAppServer((message, fake) => {
    if (message.method === "initialize") fake.emit("close", 1)
  })
  const cache = new LiveModelCache(() => fetchCodexModels(() => child, "/tmp"), staticCodexModelCatalog, () => 0)

  expect(await cache.list()).toEqual(staticCodexModelCatalog())
  expect(cache.current()).toBeNull()
})

test("falls back to the static catalog when model/list answers with an error", async () => {
  const child = new FakeAppServer((message, fake) => {
    if (message.method === "initialize") fake.reply(message.id, { userAgent: "codex-test" })
    if (message.method === "model/list") {
      fake.stdout.write(`${JSON.stringify({ id: message.id, error: { code: -32600, message: "provider not configured" } })}\n`)
    }
  })

  expect(await fetchCodexModels(() => child, "/tmp")).toBeNull()
})

test("falls back when codex cannot be spawned", async () => {
  const catalog = await fetchCodexModels(() => {
    throw new Error("spawn codex ENOENT")
  }, "/tmp")
  expect(catalog).toBeNull()
})

test("caches the live list for the ttl and keeps it when a refresh fails", async () => {
  let clock = 0
  let calls = 0
  const live = { models: [{ id: "gpt-6.3-astra", label: "GPT-6.3 Astra" }], defaultModel: "gpt-6.3-astra" }
  const cache = new LiveModelCache(async () => {
    calls += 1
    return calls === 1 ? live : null
  }, staticCodexModelCatalog, () => clock)

  expect(await cache.list()).toEqual(live)
  expect(await cache.list()).toEqual(live)
  expect(calls).toBe(1)
  clock = MODEL_LIST_TTL_MS + 1
  expect(await cache.list()).toEqual(live)
  expect(calls).toBe(2)
  expect(cache.current()).toEqual(live)
})

test("shares one app-server spawn between concurrent requests", async () => {
  let calls = 0
  const cache = new LiveModelCache(async () => {
    calls += 1
    return null
  }, staticCodexModelCatalog, () => 0)

  await Promise.all([cache.list(), cache.list(), cache.list()])
  expect(calls).toBe(1)
})
