import { describe, expect, test } from "vite-plus/test"
import { parseOpenRouterModels, OpenRouterModelCache } from "#server/openrouter-models.ts"

const RAW = {
  data: [
    { id: "anthropic/claude-sonnet-4", name: "Claude Sonnet 4", context_length: 200000, supported_parameters: ["tools", "temperature"] },
    { id: "x/no-tools", name: "No Tools", context_length: 8000, supported_parameters: ["temperature"] },
  ],
}

describe("parseOpenRouterModels", () => {
  test("keeps only tool-capable models, mapped to OpenRouterModel", () => {
    expect(parseOpenRouterModels(RAW)).toEqual([
      { id: "anthropic/claude-sonnet-4", label: "Claude Sonnet 4", contextLength: 200000 },
    ])
  })
  test("tolerates missing fields without throwing", () => {
    expect(parseOpenRouterModels({})).toEqual([])
    expect(parseOpenRouterModels({ data: [{ id: "y", supported_parameters: ["tools"] }] }))
      .toEqual([{ id: "y", label: "y", contextLength: 0 }])
  })
})

describe("expiration parsing", () => {
  test("keeps the expiration date OpenRouter lists for a retiring model", () => {
    const models = parseOpenRouterModels({
      data: [{ id: "google/gemini-3.6-flash", supported_parameters: ["tools"], expiration_date: "2027-01-28" }],
    })
    expect(models[0]?.expiresOn).toBe("2027-01-28")
  })

  test("leaves expiresOn out when the date is null, empty or missing", () => {
    const models = parseOpenRouterModels({
      data: [
        { id: "a/null", supported_parameters: ["tools"], expiration_date: null },
        { id: "a/empty", supported_parameters: ["tools"], expiration_date: "" },
        { id: "a/missing", supported_parameters: ["tools"] },
      ],
    })
    expect(models.map((model) => Object.hasOwn(model, "expiresOn"))).toEqual([false, false, false])
  })
})

describe("pricing parsing", () => {
  test("parses per-token pricing when present", () => {
    const models = parseOpenRouterModels({
      data: [{
        id: "anthropic/claude-sonnet-4",
        name: "Claude Sonnet 4",
        context_length: 200000,
        supported_parameters: ["tools"],
        pricing: { prompt: "0.000003", completion: "0.000015" },
      }],
    })
    expect(models[0]?.pricing).toEqual({ promptPerTok: 0.000003, completionPerTok: 0.000015 })
  })

  test("omits pricing when fields are missing or malformed", () => {
    const models = parseOpenRouterModels({
      data: [{
        id: "x/y",
        supported_parameters: ["tools"],
        pricing: { prompt: "abc" },
      }],
    })
    expect(models[0]?.pricing).toBeUndefined()
  })

  test("omits pricing when a field is null", () => {
    const models = parseOpenRouterModels({
      data: [{ id: "x/y", supported_parameters: ["tools"], pricing: { prompt: null, completion: "0.001" } }],
    })
    expect(models[0]?.pricing).toBeUndefined()
  })

  test("omits pricing for empty or whitespace strings", () => {
    const models = parseOpenRouterModels({
      data: [{ id: "x/y", supported_parameters: ["tools"], pricing: { prompt: "", completion: " " } }],
    })
    expect(models[0]?.pricing).toBeUndefined()
  })

  test("parses the cache-read rate when the row carries one", () => {
    const models = parseOpenRouterModels({
      data: [{
        id: "openai/gpt-6.2-sol",
        supported_parameters: ["tools"],
        pricing: { prompt: "0.000002", completion: "0.00001", input_cache_read: "0.0000001" },
      }],
    })
    expect(models[0]?.pricing).toEqual({ promptPerTok: 0.000002, completionPerTok: 0.00001, cacheReadPerTok: 0.0000001 })
  })

  test("ignores a malformed cache-read rate and keeps the prompt and completion rates", () => {
    const models = parseOpenRouterModels({
      data: [{
        id: "x/y",
        supported_parameters: ["tools"],
        pricing: { prompt: "0.000002", completion: "0.00001", input_cache_read: "n/a" },
      }],
    })
    expect(models[0]?.pricing).toEqual({ promptPerTok: 0.000002, completionPerTok: 0.00001 })
  })

  test("accepts a numeric (non-string) price", () => {
    const models = parseOpenRouterModels({
      data: [{ id: "x/y", supported_parameters: ["tools"], pricing: { prompt: 0.000003, completion: 0.000015 } }],
    })
    expect(models[0]?.pricing).toEqual({ promptPerTok: 0.000003, completionPerTok: 0.000015 })
  })
})

describe("OpenRouterModelCache", () => {
  test("fetches once, serves cache within TTL, refetches after TTL", async () => {
    let calls = 0
    let now = 1000
    const cache = new OpenRouterModelCache({
      fetchRaw: async () => { calls++; return RAW },
      ttlMs: 100,
      now: () => now,
    })
    expect((await cache.list()).length).toBe(1)
    expect((await cache.list()).length).toBe(1)
    expect(calls).toBe(1)
    now = 1200
    await cache.list()
    expect(calls).toBe(2)
  })
  test("on fetch failure returns last good list", async () => {
    let fail = false
    const cache = new OpenRouterModelCache({
      fetchRaw: async () => { if (fail) throw new Error("net"); return RAW },
      ttlMs: 0,
      now: () => Date.now(),
    })
    await cache.list()
    fail = true
    expect((await cache.list()).length).toBe(1)
  })
  test("throws if first fetch fails and no cache exists", async () => {
    const cache = new OpenRouterModelCache({
      fetchRaw: async () => { throw new Error("net") },
      ttlMs: 1000,
      now: () => 0,
    })
    await expect(cache.list()).rejects.toThrow("net")
  })
})
