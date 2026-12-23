import { describe, expect, test } from "vite-plus/test"
import {
  KANNA_PLUGIN_MANIFEST_FILENAME,
  isValidPluginId,
  parseKannaPluginManifest,
  resolvePluginEntry,
} from "#shared/plugins/manifest.ts"

function ok(json: Record<string, unknown>) {
  return parseKannaPluginManifest(JSON.stringify(json))
}

describe("plugin id rules", () => {
  test.each([
    ["hello", true],
    ["hello-kanna", true],
    ["a1", true],
    ["a".repeat(64), true],
    ["", false],
    ["a", false],
    ["A".repeat(4), false],
    ["1hello", false],
    ["-hello", false],
    ["hello_kanna", false],
    ["hello.kanna", false],
    ["hello/../etc", false],
    ["a".repeat(65), false],
  ])("isValidPluginId(%o) === %o", (id, expected) => {
    expect(isValidPluginId(id)).toBe(expected)
  })

  test("the reserved host id is refused", () => {
    expect(ok({ id: "kanna", name: "X", version: "1.0.0", kannaPluginApi: 1 })).toMatchObject({
      ok: false,
      code: "reserved_id",
    })
  })
})

describe("parseKannaPluginManifest", () => {
  test("accepts a minimal valid manifest", () => {
    const result = ok({ id: "hello", name: "Hello", version: "0.1.0", kannaPluginApi: 1 })
    expect(result).toEqual({
      ok: true,
      manifest: { id: "hello", name: "Hello", version: "0.1.0", kannaPluginApi: 1, entry: null },
    })
  })

  test("keeps an explicit entry", () => {
    const result = ok({ id: "hello", name: "Hello", version: "0.1.0", kannaPluginApi: 1, entry: "src/main.ts" })
    expect(result).toMatchObject({ ok: true, manifest: { entry: "src/main.ts" } })
  })

  test.each([
    ["not json at all", "invalid_json"],
    ["[]", "not_an_object"],
    ["null", "not_an_object"],
    ['"a string"', "not_an_object"],
  ])("rejects %o as %o", (raw, code) => {
    expect(parseKannaPluginManifest(raw)).toMatchObject({ ok: false, code })
  })

  test.each([
    [{ name: "X", version: "1.0.0", kannaPluginApi: 1 }, "invalid_id", "id"],
    [{ id: "Bad Id", name: "X", version: "1.0.0", kannaPluginApi: 1 }, "invalid_id", "id"],
    [{ id: "hello", version: "1.0.0", kannaPluginApi: 1 }, "invalid_name", "name"],
    [{ id: "hello", name: "   ", version: "1.0.0", kannaPluginApi: 1 }, "invalid_name", "name"],
    [{ id: "hello", name: "X", kannaPluginApi: 1 }, "invalid_version", "version"],
    [{ id: "hello", name: "X", version: "1.0.0" }, "unsupported_api", "kannaPluginApi"],
    [{ id: "hello", name: "X", version: "1.0.0", kannaPluginApi: 2 }, "unsupported_api", "kannaPluginApi"],
    [{ id: "hello", name: "X", version: "1.0.0", kannaPluginApi: "1" }, "unsupported_api", "kannaPluginApi"],
  ])("rejects %o as %o and names the field %o", (json, code, field) => {
    expect(ok(json)).toMatchObject({ ok: false, code, message: expect.stringContaining(`"${field}"`) })
  })

  test.each([
    "/absolute/main.ts",
    "../outside.ts",
    "nested/../../escape.ts",
    "",
  ])("rejects entry %o as invalid_entry", (entry) => {
    expect(ok({ id: "hello", name: "X", version: "1.0.0", kannaPluginApi: 1, entry })).toMatchObject({
      ok: false,
      code: "invalid_entry",
    })
  })

  test("the manifest filename does not collide with Claude Code's plugin catalog", () => {
    expect(KANNA_PLUGIN_MANIFEST_FILENAME).toBe("kanna-plugin.json")
  })
})

describe("resolvePluginEntry", () => {
  test("defaults to index.ts when the manifest names no entry", () => {
    expect(resolvePluginEntry(null)).toBe("index.ts")
  })

  test("returns the declared entry verbatim", () => {
    expect(resolvePluginEntry("src/main.tsx")).toBe("src/main.tsx")
  })
})
