import { describe, expect, test } from "vite-plus/test"
import { readdirSync, readFileSync, statSync } from "node:fs"
import { join } from "node:path"

const RAW_INK = /\btext-(warning|info|success)(?![a-z-])/g

function walk(dir: string, out: string[] = []): string[] {
  for (const name of readdirSync(dir)) {
    const full = join(dir, name)
    if (statSync(full).isDirectory()) walk(full, out)
    else if (/\.tsx?$/.test(name) && !name.includes(".test.")) out.push(full)
  }
  return out
}

describe("raw semantic tokens are never used as ink", () => {
  const root = join(import.meta.dirname, "../../..")

  test("no client or shared source paints text with a raw semantic token", () => {
    const offenders: string[] = []
    for (const dir of ["src/client", "src/shared"]) {
      for (const file of walk(join(root, dir))) {
        const rel = file.slice(root.length + 1).replaceAll("\\", "/")
        const hits = readFileSync(file, "utf8").match(RAW_INK)
        if (hits) offenders.push(`${rel}: ${hits.join(", ")}`)
      }
    }
    expect(offenders).toEqual([])
  })
})
