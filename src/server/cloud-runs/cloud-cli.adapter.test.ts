import { mkdtempSync, rmSync, writeFileSync } from "node:fs"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { afterEach, expect, test } from "vite-plus/test"
import { createClaudeCloudCli } from "#server/cloud-runs/cloud-cli.adapter.ts"

const CLI_ASKING_FOR_TRUST = String.raw`
const show = (text) => process.stdout.write(text)
process.stdin.setRawMode(true)
show("\r\n\x1b[2G\x1b[1mTrust\x1b[8Gthis\x1b[13Grepository?\x1b[22m\r\n\x1b[2G/repos/widgets\r\n")
show("\x1b[2G\x1b[38;2;177;185;249m❯\x1b[4GNo,\x1b[8Gexit\x1b[39m\r\n\x1b[4GYes,\x1b[9GI\x1b[11Gtrust\x1b[17Gthis\x1b[22Grepository\r\n")
const NO = "\r\x1b[1A❯\x1b[4GNo, exit\r\x1b[1B \x1b[4GYes, I trust this repository"
const YES = "\r\x1b[1A \x1b[4GNo, exit\r\x1b[1B❯\x1b[4GYes, I trust this repository"
let trusted = false
let acceptsKeys = false
setTimeout(() => {
  acceptsKeys = true
  if (trusted) show(NO)
  trusted = false
}, 150)
process.stdin.on("data", (keys) => {
  for (const key of keys.toString().match(/\x1b\[B|\r/g) ?? []) {
    if (key === "\r" && acceptsKeys) {
      show(trusted ? "\r\nhttps://claude.ai/code/session_trusted\r\n" : "\r\nExited\r\n")
      process.exit(trusted ? 0 : 1)
    }
    if (key !== "\r") {
      trusted = true
      show(YES)
    }
  }
})
`

const folders: string[] = []

afterEach(() => {
  for (const folder of folders.splice(0)) rmSync(folder, { recursive: true, force: true })
})

test("a cloud session starts in a repository the Claude CLI has not trusted yet, instead of failing on its trust prompt", async () => {
  const cwd = mkdtempSync(join(tmpdir(), "kanna-cloud-cli-"))
  folders.push(cwd)
  const cliPath = join(cwd, "claude.mjs")
  writeFileSync(cliPath, CLI_ASKING_FOR_TRUST)
  const cli = createClaudeCloudCli((...args) => [process.execPath, cliPath, ...args])

  const session = await cli.createSession({ cwd, prompt: "add a greeting", name: "Greeting", model: null })

  expect(session.sessionId).toBe("session_trusted")
})
