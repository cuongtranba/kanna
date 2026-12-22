import { describe, expect, it } from "vite-plus/test"
import { BEACON_RELEASE_TARGETS } from "#beacon/self-update.ts"
import { assetFor, compileArgv, embedsJavaScriptBundle, selectTargets } from "#scripts/build-beacon.ts"

describe("build-beacon", () => {
  it("compiles the default assets ahead of time, under the names installed beacons already download", () => {
    for (const target of BEACON_RELEASE_TARGETS) {
      expect(assetFor(target, "aot")).toBe(target.asset)
      expect(compileArgv(target, "aot", "out")).toContain("--aot")
    }
  })

  it("keeps the JIT rollback under its own asset names, trimmed and never compiled ahead of time", () => {
    expect(BEACON_RELEASE_TARGETS.map((target) => assetFor(target, "jit"))).toEqual([
      "kanna-beacon-darwin-arm64-jit",
      "kanna-beacon-darwin-x64-jit",
      "kanna-beacon-linux-x64-jit",
      "kanna-beacon-linux-arm64-jit",
      "kanna-beacon-windows-x64-jit.exe",
    ])
    for (const target of BEACON_RELEASE_TARGETS) {
      const argv = compileArgv(target, "jit", "out")
      expect(argv).toContain("--trim")
      expect(argv).not.toContain("--aot")
    }
  })

  it("never asks for an ahead-of-time cross-compile, which Bun refuses, while the JIT build covers every target", () => {
    const host = { platform: "linux", arch: "x64" }
    expect(selectTargets("aot", false, host).map((target) => target.bunTarget)).toEqual(["bun-linux-x64"])
    expect(selectTargets("jit", false, host)).toEqual(BEACON_RELEASE_TARGETS)
    expect(selectTargets("jit", true, host).map((target) => target.bunTarget)).toEqual(["bun-linux-x64"])
    expect(() => selectTargets("aot", false, { platform: "freebsd", arch: "x64" })).toThrow("freebsd-x64")
  })

  it("recognises a JIT binary by its embedded bundle, so a Bun that ignores --aot cannot pass one off as native", () => {
    expect(embedsJavaScriptBundle(Buffer.from("\0\0// src/beacon/entry.adapter.ts\nimport { hostname }"))).toBe(true)
    expect(embedsJavaScriptBundle(Buffer.from("\0\0./src/beacon/entry.adapter.ts:57:1\0"))).toBe(false)
  })
})
