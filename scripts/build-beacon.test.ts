import { describe, expect, it } from "vite-plus/test"
import { BEACON_RELEASE_TARGETS } from "#beacon/self-update.ts"
import { compileArgv, embedsJavaScriptBundle, hostTarget } from "#scripts/build-beacon.ts"

describe("build-beacon", () => {
  it("compiles every shipped target ahead of time", () => {
    for (const target of BEACON_RELEASE_TARGETS) {
      expect(compileArgv(target, "out")).toContain("--aot")
    }
  })

  it("builds only for its own host, because Bun refuses to cross-compile ahead of time", () => {
    expect(hostTarget({ platform: "linux", arch: "x64" }).bunTarget).toBe("bun-linux-x64")
    expect(() => hostTarget({ platform: "freebsd", arch: "x64" })).toThrow("freebsd-x64")
  })

  it("recognises a JIT binary by its embedded bundle, so a Bun that ignores --aot cannot pass one off as native", () => {
    expect(embedsJavaScriptBundle(Buffer.from("\0\0// src/beacon/entry.adapter.ts\nimport { hostname }"))).toBe(true)
    expect(embedsJavaScriptBundle(Buffer.from("\0\0./src/beacon/entry.adapter.ts:57:1\0"))).toBe(false)
  })
})
