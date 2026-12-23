import { describe, expect, test } from "vite-plus/test"
import { existsSync, mkdtempSync, readFileSync, rmSync, statSync } from "node:fs"
import { tmpdir } from "node:os"
import { join } from "node:path"

const REPO_ROOT = join(import.meta.dirname, "../..")
const HOOK_PATH = join(REPO_ROOT, ".githooks/pre-commit")

describe("gitleaks pre-commit hook", () => {
  test("hook file exists at .githooks/pre-commit", () => {
    expect(existsSync(HOOK_PATH)).toBe(true)
  })

  test("hook file is executable", () => {
    const mode = statSync(HOOK_PATH).mode
    expect(mode & 0o100).toBe(0o100)
  })

  test("hook uses git --staged subcommand, not the removed gitleaks protect", () => {
    const content = readFileSync(HOOK_PATH, "utf-8")
    expect(content).toContain("git --staged")
    expect(content).not.toContain("gitleaks protect")
  })

  test("a commit goes through with a notice when neither gitleaks nor docker is on PATH", () => {
    const emptyPath = mkdtempSync(join(tmpdir(), "kanna-empty-path-"))
    try {
      const run = Bun.spawnSync(["/bin/sh", HOOK_PATH], {
        cwd: REPO_ROOT,
        env: { PATH: emptyPath, GIT_TERMINAL_PROMPT: "0" },
        stdin: "ignore",
        stdout: "pipe",
        stderr: "pipe",
      })
      expect(run.stderr.toString()).toContain("gitleaks not installed")
      expect(run.exitCode).toBe(0)
    } finally {
      rmSync(emptyPath, { recursive: true, force: true })
    }
  })

  test("hook uses --no-banner and --redact flags", () => {
    const content = readFileSync(HOOK_PATH, "utf-8")
    expect(content).toContain("--no-banner")
    expect(content).toContain("--redact")
  })
})
