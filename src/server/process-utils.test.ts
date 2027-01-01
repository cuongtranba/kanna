import { spawnSync } from "node:child_process"
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs"
import { tmpdir } from "node:os"
import path from "node:path"
import { afterEach, describe, expect, test } from "vite-plus/test"
import { hasCommand, spawnDetached } from "#server/process-utils.adapter.ts"

describe("spawnDetached", () => {
  test("rejects when the command does not exist", async () => {
    await expect(spawnDetached("definitely-not-a-real-command-kanna", [])).rejects.toThrow("Command not found")
  })

  test("resolves when the process starts successfully", async () => {
    await expect(spawnDetached("sh", ["-c", "exit 0"])).resolves.toBeUndefined()
  })
})

describe("hasCommand", () => {
  const homes: string[] = []

  afterEach(() => {
    for (const home of homes.splice(0)) rmSync(home, { recursive: true, force: true })
  })

  function brokenProfileEnv(): NodeJS.ProcessEnv {
    const home = mkdtempSync(path.join(tmpdir(), "kanna-broken-profile-"))
    homes.push(home)
    writeFileSync(path.join(home, ".profile"), ": \"${KANNA_TEST_UNSET?profile is broken}\"\n")
    const env: NodeJS.ProcessEnv = { ...process.env, HOME: home }
    delete env.KANNA_TEST_UNSET
    return env
  }

  test("returns false for a non-existent command", () => {
    expect(hasCommand("definitely-not-a-real-command-kanna")).toBe(false)
  })

  test("returns true for a command that exists on the current platform", () => {
    const knownCommand = process.platform === "win32" ? "where" : "ls"
    expect(hasCommand(knownCommand)).toBe(true)
  })

  test("the fixture profile really kills a login sh", () => {
    const result = spawnSync("sh", ["-lc", "command -v sh"], { stdio: "ignore", env: brokenProfileEnv() })
    expect(result.status).not.toBe(0)
  })

  test("finds a command on PATH when the login profile is broken", () => {
    expect(hasCommand("sh", brokenProfileEnv())).toBe(true)
  })

  test("finds an executable on the PATH it is given when the login profile is broken", () => {
    const env = brokenProfileEnv()
    const bin = path.join(env.HOME ?? "", "bin")
    mkdirSync(bin)
    writeFileSync(path.join(bin, "kanna-fixture-cli"), "#!/bin/sh\nexit 0\n", { mode: 0o755 })
    expect(hasCommand("kanna-fixture-cli", { ...env, PATH: `${bin}${path.delimiter}${env.PATH ?? ""}` })).toBe(true)
  })

  test("reports a missing command as missing when the login profile is broken", () => {
    expect(hasCommand("definitely-not-a-real-command-kanna", brokenProfileEnv())).toBe(false)
  })
})
