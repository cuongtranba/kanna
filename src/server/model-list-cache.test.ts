import { expect, test } from "vite-plus/test"
import { MODEL_LIST_TTL_MS, ModelListCache } from "#server/model-list-cache.ts"

const STATIC = { models: [{ id: "gpt-5.5", label: "GPT-5.5" }], defaultModel: "gpt-5.5" }
const staticCatalog = () => STATIC

test("caches the live list for the ttl and keeps it when a refresh fails", async () => {
  let clock = 0
  let calls = 0
  const live = { models: [{ id: "gpt-6.3-astra", label: "GPT-6.3 Astra" }], defaultModel: "gpt-6.3-astra" }
  const cache = new ModelListCache(async () => {
    calls += 1
    return calls === 1 ? live : null
  }, staticCatalog, () => clock)

  expect(await cache.list()).toEqual(live)
  expect(await cache.list()).toEqual(live)
  expect(calls).toBe(1)
  clock = MODEL_LIST_TTL_MS + 1
  expect(await cache.list()).toEqual(live)
  expect(calls).toBe(2)
  expect(cache.current()).toEqual(live)
})

test("shares one fetch between concurrent requests", async () => {
  let calls = 0
  const cache = new ModelListCache(async () => {
    calls += 1
    return null
  }, staticCatalog, () => 0)

  await Promise.all([cache.list(), cache.list(), cache.list()])
  expect(calls).toBe(1)
})

test("answers with the fallback until a fetch succeeds", async () => {
  const cache = new ModelListCache(async () => null, staticCatalog, () => 0)

  expect(await cache.list()).toEqual(STATIC)
  expect(cache.current()).toBeNull()
})
