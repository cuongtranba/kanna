import { describe, expect, it } from "vite-plus/test"
import { BEACON_RELEASE_TARGETS } from "#beacon/self-update.ts"
import { compileArgv } from "#scripts/build-beacon.ts"

describe("build-beacon compile argv", () => {
  it.each(BEACON_RELEASE_TARGETS)("trims the unused Bun runtime from $asset", (target) => {
    const argv = compileArgv(target, `dist-beacon/${target.asset}`)
    expect(argv.slice(0, 3)).toEqual(["bun", "build", "--compile"])
    expect(argv).toContain("--trim")
    expect(argv).toContain(`--target=${target.bunTarget}`)
    expect(argv).toContain(`--outfile=dist-beacon/${target.asset}`)
    expect(argv.at(-1)).toBe("src/beacon/entry.adapter.ts")
  })
})
