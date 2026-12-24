import { describe, expect, it } from "vite-plus/test"
import { embedsJavaScriptBundle } from "#scripts/aot-build.ts"
import { beaconProgram, hostTarget } from "#scripts/build-beacon.ts"

describe("build-beacon", () => {
  it("builds only for its own host, because Bun refuses to cross-compile ahead of time", () => {
    expect(hostTarget({ platform: "linux", arch: "x64" }).bunTarget).toBe("bun-linux-x64")
    expect(() => hostTarget({ platform: "freebsd", arch: "x64" })).toThrow("freebsd-x64")
  })

  it("recognises a JIT binary by its embedded bundle, so a Bun that ignores the aot option cannot pass one off as native", () => {
    const { entry } = beaconProgram(hostTarget({ platform: "linux", arch: "x64" }))
    expect(embedsJavaScriptBundle(Buffer.from("\0\0// src/beacon/entry.adapter.ts\nimport { hostname }"), entry)).toBe(true)
    expect(embedsJavaScriptBundle(Buffer.from("\0\0./src/beacon/entry.adapter.ts:57:1\0"), entry)).toBe(false)
  })
})
