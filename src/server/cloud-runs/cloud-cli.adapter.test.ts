import { mkdtempSync, rmSync, writeFileSync } from "node:fs"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { afterEach, expect, test } from "vite-plus/test"
import type { JsonObject } from "#shared/json.ts"
import { createClaudeCloudCli } from "#server/cloud-runs/cloud-cli.adapter.ts"
import { readSignedInAccount } from "#server/signed-in-claude.adapter.ts"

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

function answering(pages: Record<string, { status: number; body: JsonObject }>) {
  const asked: { url: string; headers: Headers }[] = []
  const cli = createClaudeCloudCli(undefined, {
    readAccount: async () => ({ accessToken: "signed-in-access", organizationUuid: "org-1" }),
    fetch: async (url, init) => {
      asked.push({ url, headers: new Headers(init.headers) })
      const page = pages[new URL(url).searchParams.get("cursor") ?? "first"] ?? { status: 500, body: {} }
      return new Response(JSON.stringify(page.body), { status: page.status })
    },
  })
  return { cli, asked }
}

function said(uuid: string, text: string): JsonObject {
  return { payload: { type: "assistant", uuid, message: { role: "assistant", content: [{ type: "text", text }] } } }
}

test("the transcript of a cloud session is read page by page as the signed-in account, and the next read starts at the last page", async () => {
  const { cli, asked } = answering({
    first: { status: 200, body: { data: [said("a", "one"), { payload: null }], next_cursor: "page-2" } },
    "page-2": { status: 200, body: { data: [said("b", "two")], next_cursor: null } },
  })

  const transcript = await cli.readTranscript({ sessionId: "session_abc", resumeAt: null })

  expect(transcript).toMatchObject({ kind: "records", resumeAt: "page-2", records: [{ uuid: "a" }, { uuid: "b" }] })
  expect(asked.map(({ url }) => new URL(url).pathname)).toEqual(Array(2).fill("/v1/code/sessions/session_abc/teleport-events"))
  expect(asked[0]?.headers.get("authorization")).toBe("Bearer signed-in-access")
  expect(asked[0]?.headers.get("x-organization-uuid")).toBe("org-1")

  await cli.readTranscript({ sessionId: "session_abc", resumeAt: "page-2" })
  expect(new URL(asked.at(-1)?.url ?? "").searchParams.get("cursor")).toBe("page-2")
})

test("a refusal to show the session is reported with Claude's reason instead of thrown", async () => {
  const { cli } = answering({
    first: { status: 403, body: { error: { message: "This session requires a trusted device." } } },
  })

  expect(await cli.readTranscript({ sessionId: "session_abc", resumeAt: null }))
    .toEqual({ kind: "unavailable", reason: "This session requires a trusted device." })
})

test("the prompts of a cloud session are read from its events page after page, and a verdict is posted back to the same session as its answer", async () => {
  const asked = { type: "control_request", request_id: "request-1", request: { subtype: "can_use_tool", tool_name: "mcp__claude-code-remote__delete_trigger", tool_use_id: "toolu_1", server_ask_title: "Claude wants to delete a routine", input: { trigger_id: "trig_1" } } }
  const pages: Record<string, JsonObject> = {
    first: { data: [{ type: "assistant", uuid: "a" }, asked, { type: "control_request", request_id: "other", request: { subtype: "initialize" } }], has_more: true, last_id: "event-3" },
    "event-3": { data: [{ type: "control_request", request_id: "request-2", request: { subtype: "can_use_tool", tool_name: "Bash", tool_use_id: "toolu_2", input: {} } }, { type: "control_response", response: { subtype: "success", request_id: "request-2" } }], has_more: false, last_id: "event-5" },
  }
  const sent: { url: URL; method: string; headers: Headers; body: string }[] = []
  const cli = createClaudeCloudCli(undefined, {
    readAccount: async () => ({ accessToken: "signed-in-access", organizationUuid: "org-1" }),
    fetch: async (url, init) => {
      sent.push({ url: new URL(url), method: init.method ?? "GET", headers: new Headers(init.headers), body: init.body ?? "" })
      return new Response(JSON.stringify(init.method === "POST" ? {} : pages[new URL(url).searchParams.get("after_id") ?? "first"] ?? {}), { status: 200 })
    },
  })

  const news = await cli.readPrompts({ sessionId: "session_abc", resumeAt: null })

  expect(news).toMatchObject({ resumeAt: "event-5", settled: ["request-2"] })
  expect(news?.asked[0]).toEqual({ requestId: "request-1", toolUseId: "toolu_1", toolName: "mcp__claude-code-remote__delete_trigger", title: "Claude wants to delete a routine", input: { trigger_id: "trig_1" } })
  expect(news?.asked.map((prompt) => prompt.requestId)).toEqual(["request-1", "request-2"])
  expect(sent.map(({ url }) => url.pathname)).toEqual(Array(2).fill("/v1/sessions/session_abc/events"))
  expect(sent[0]?.headers.get("authorization")).toBe("Bearer signed-in-access")

  const prompt = news?.asked[0]
  if (!prompt) throw new Error("no prompt was read")
  await cli.answerPrompt({ sessionId: "session_abc", prompt, verdict: { behavior: "allow", updatedInput: { trigger_id: "trig_1" } } })
  await cli.answerPrompt({ sessionId: "session_abc", prompt, verdict: { behavior: "deny", message: "No." } })

  expect(sent.slice(2).map(({ method, url }) => `${method} ${url.pathname}`)).toEqual(Array(2).fill("POST /v1/sessions/session_abc/events"))
  expect(sent.slice(2).map(({ body }) => JSON.parse(body))).toEqual([
    { events: [{ type: "control_response", response: { subtype: "success", request_id: "request-1", response: { behavior: "allow", toolUseID: "toolu_1", updatedInput: { trigger_id: "trig_1" } } } }] },
    { events: [{ type: "control_response", response: { subtype: "success", request_id: "request-1", response: { behavior: "deny", toolUseID: "toolu_1", message: "No." } } }] },
  ])
})

test("a session whose events Claude will not show has no prompts to read, instead of failing the run", async () => {
  const cli = createClaudeCloudCli(undefined, {
    readAccount: async () => ({ accessToken: "signed-in-access", organizationUuid: "org-1" }),
    fetch: async () => new Response(JSON.stringify({ error: { message: "This session requires a trusted device." } }), { status: 403 }),
  })

  expect(await cli.readPrompts({ sessionId: "session_abc", resumeAt: null })).toBeNull()
})

test("the sign-in of the Claude CLI is read from its configuration folder", async () => {
  const home = mkdtempSync(join(tmpdir(), "kanna-cloud-home-"))
  folders.push(home)
  writeFileSync(join(home, ".credentials.json"), JSON.stringify({ claudeAiOauth: { accessToken: "from-file" } }))
  writeFileSync(join(home, ".claude.json"), JSON.stringify({ oauthAccount: { organizationUuid: "org-file" } }))

  expect(await readSignedInAccount({ CLAUDE_CONFIG_DIR: home }, "linux")).toEqual({ accessToken: "from-file", organizationUuid: "org-file" })
  expect(await readSignedInAccount({ CLAUDE_CONFIG_DIR: join(home, "missing") }, "linux")).toBeNull()
})
