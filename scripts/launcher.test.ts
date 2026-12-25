import { spawnSync } from "node:child_process"
import { chmodSync, copyFileSync, mkdirSync, mkdtempSync, realpathSync, rmSync, symlinkSync, writeFileSync } from "node:fs"
import { tmpdir } from "node:os"
import { dirname, join } from "node:path"
import { afterEach, beforeEach, expect, test } from "vite-plus/test"
import {
  CLI_CHILD_COMMAND_ENV_VAR,
  CLI_CHILD_MODE,
  CLI_CHILD_MODE_ENV_VAR,
  CLI_STARTUP_UPDATE_RESTART_EXIT_CODE,
} from "#server/restart.ts"

const LAUNCHER = join(import.meta.dirname, "../bin/kanna")
const PROGRAM = join(import.meta.dirname, "../src/server/main.adapter.ts")

let root = ""
let launcher = ""

beforeEach(() => {
  root = realpathSync(mkdtempSync(join(tmpdir(), "kanna-launcher-")))
  launcher = join(root, "bin/kanna")
  mkdirSync(join(root, "bin"))
  copyFileSync(LAUNCHER, launcher)
  chmodSync(launcher, 0o755)
})
afterEach(() => rmSync(root, { recursive: true, force: true }))

function writeProgram(path: string, script: string): void {
  mkdirSync(dirname(path), { recursive: true })
  writeFileSync(path, `#!/bin/sh\n${script}\n`)
  chmodSync(path, 0o755)
}

function buildExecutable(script: string): void {
  writeProgram(join(root, "dist/server/kanna"), script)
}

function buildSupervisedServer(server: string): void {
  buildExecutable(`[ "$${CLI_CHILD_MODE_ENV_VAR}" = ${CLI_CHILD_MODE} ] || exec "${process.execPath}" "${PROGRAM}" "$@"\n${server}`)
}

function launch(command: string, env: Readonly<Record<string, string>> = {}) {
  const { status, stdout, stderr } = spawnSync(command, ["--port", "1"], {
    cwd: root,
    env: { PATH: "/usr/bin:/bin", ...env },
    stdio: ["ignore", "pipe", "pipe"],
    encoding: "utf8",
    timeout: 20_000,
  })
  return { status, stdout: stdout.trim(), stderr: stderr.trim() }
}

test("restarts through the path it was launched by, so an update that repoints it takes effect", () => {
  buildExecutable(`echo "$${CLI_CHILD_COMMAND_ENV_VAR} $*"`)
  const installed = join(root, "kanna-on-path")
  symlinkSync(launcher, installed)
  expect(launch(installed).stdout).toBe(`${installed} --port 1`)
})

test("restarts through an absolute path when it was launched by a relative one", () => {
  buildExecutable(`echo "$${CLI_CHILD_COMMAND_ENV_VAR}"`)
  expect(launch("./bin/kanna").stdout).toBe(`${root}/./bin/kanna`)
})

test("restarts itself when it was started from a terminal inside another Kanna", () => {
  buildExecutable(`echo "$${CLI_CHILD_COMMAND_ENV_VAR}"`)
  expect(launch(launcher, { [CLI_CHILD_COMMAND_ENV_VAR]: "/other/kanna" }).stdout).toBe(launcher)
})

test("starts the Kanna that was launched when PATH names another one", () => {
  buildSupervisedServer("echo launched")
  writeProgram(join(root, "path/kanna"), "echo other")
  expect(launch(launcher, { PATH: `${root}/path:/usr/bin:/bin` })).toEqual({ status: 0, stdout: "launched", stderr: "" })
})

test("restarts into the version an update put on PATH", () => {
  buildSupervisedServer(`echo launched; exit ${CLI_STARTUP_UPDATE_RESTART_EXIT_CODE}`)
  writeProgram(join(root, "path/kanna"), "echo updated")
  const { status, stdout } = launch(launcher, { PATH: `${root}/path:/usr/bin:/bin` })
  expect(status).toBe(0)
  expect(stdout).toMatch(/^launched\n[^]*\nupdated$/)
})

test("restarts the Kanna that was launched when an update leaves none on PATH", () => {
  buildSupervisedServer(`[ -e updated ] && echo updated && exit 0; touch updated; exit ${CLI_STARTUP_UPDATE_RESTART_EXIT_CODE}`)
  const { status, stdout } = launch(launcher)
  expect(status).toBe(0)
  expect(stdout).toMatch(/\nupdated$/)
})

test("tells a checkout that was never built to build, instead of blaming the platform", () => {
  writeFileSync(join(root, ".git"), "gitdir: elsewhere")
  const { status, stderr } = launch(launcher)
  expect(status).toBe(1)
  expect(stderr).toContain("bun run build")
  expect(stderr).not.toContain("no executable for")
})

test("tells an install without its platform package to install again", () => {
  const { status, stderr } = launch(launcher)
  expect(status).toBe(1)
  expect(stderr).toContain("no executable for")
  expect(stderr).not.toContain("bun run build")
})
