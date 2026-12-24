import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { afterEach, beforeEach, describe, expect, test } from "vite-plus/test"
import { findInstalledFile } from "#server/executable.adapter.ts"

const CLAUDE = "@anthropic-ai/claude-agent-sdk-linux-x64/claude"

describe("findInstalledFile", () => {
  let root = ""

  beforeEach(() => {
    root = mkdtempSync(join(tmpdir(), "kanna-installed-"))
  })
  afterEach(() => rmSync(root, { recursive: true, force: true }))

  function install(nodeModules: string): string {
    const file = join(nodeModules, CLAUDE)
    mkdirSync(join(file, ".."), { recursive: true })
    writeFileSync(file, "")
    return file
  }

  test("finds claude hoisted beside the platform package, as bun and npm install it", () => {
    const claude = install(join(root, "node_modules"))
    expect(findInstalledFile(join(root, "node_modules/@cuongtran001/kanna-linux-x64"), CLAUDE)).toBe(claude)
  })

  test("prefers the claude nested in the platform package over another version further up", () => {
    install(join(root, "node_modules"))
    const platformPackage = join(root, "node_modules/@cuongtran001/kanna-linux-x64")
    const nested = install(join(platformPackage, "node_modules"))
    expect(findInstalledFile(platformPackage, CLAUDE)).toBe(nested)
  })

  test("reports a missing claude instead of a path that cannot run", () => {
    expect(findInstalledFile(root, CLAUDE)).toBeUndefined()
  })
})
