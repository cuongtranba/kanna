import { describe, test, expect, beforeEach, afterEach } from "vite-plus/test"
import { mkdir, mkdtemp, realpath, rm, symlink } from "node:fs/promises"
import { homedir, tmpdir } from "node:os"
import { join } from "node:path"
import { confinedBoundary, workspaceBoundary } from "#server/harness-boundary.ts"
import { FULL_ACCESS_HARNESS, WORKSPACE_HARNESS } from "#shared/harness-profile.ts"
import {
  startClaudeSession,
  type CompactionEvent,
  type StartClaudeSessionArgs,
  type StartClaudeSessionDeps,
} from "#server/claude-session-start.ts"
import type { ClaudeQuery } from "#server/claude-sdk-queue.ts"
import { LOOP_BLOCKED_NATIVE_TOOLS } from "#server/claude-spawn-helpers.ts"
import { boundaryFsAdapter } from "#server/claude-boundary-fs.adapter.ts"
import { buildUserMcpServers } from "#server/claude-session-config.ts"
import type { McpServerConfig } from "#shared/mcp-types.ts"

let mockQueryFn: () => ClaudeQuery
let capturedQueryArgs: unknown
let permissionModesSet: string[]
let flagSettingsApplied: Parameters<ClaudeQuery["applyFlagSettings"]>[0][]
let mcpServersSet: Parameters<ClaudeQuery["setMcpServers"]>[0][]

const defaultFakeQ = (): ClaudeQuery => ({
  accountInfo: async () => ({ email: "test@example.com" }),
  interrupt: async () => {},
  close: () => {},
  setModel: async () => {},
  setPermissionMode: async (mode) => { permissionModesSet.push(mode) },
  applyFlagSettings: async (settings) => { flagSettingsApplied.push(settings) },
  supportedCommands: async () => [],
  getContextUsage: async () => { throw new Error("no context usage in this fake") },
  setMcpServers: async (servers) => { mcpServersSet.push(servers); return { added: Object.keys(servers), removed: [], errors: {} } },
  [Symbol.asyncIterator]: () => (async function* () {})(),
})

class FakeQueue<T> implements AsyncIterable<T> {
  private items: T[] = []
  private _closed = false
  push(item: T) {
    if (this._closed) throw new Error("Cannot push to a closed queue")
    this.items.push(item)
  }
  close() { this._closed = true }
  get closed() { return this._closed }
  get pushedItems() { return [...this.items] }
  [Symbol.asyncIterator](): AsyncIterator<T, undefined> {
    let i = 0
    return {
      next: async (): Promise<IteratorResult<T, undefined>> => {
        if (i < this.items.length) return { done: false, value: this.items[i++] }
        return { done: true, value: undefined }
      },
    }
  }
}

function makeFakeDeps(bypassAllowed = false): StartClaudeSessionDeps {
  return {
    query: (params) => {
      capturedQueryArgs = params
      return mockQueryFn()
    },
    isBypassPermissionsAllowed: () => bypassAllowed,
    buildCanUseTool: () => async () => ({ behavior: "allow" as const }),
    buildClaudeEnv: (env) => env,
    loopBlockedNativeTools: LOOP_BLOCKED_NATIVE_TOOLS,
    AsyncMessageQueueCtor: FakeQueue,
    toClaudeMessageStream: () => (async function* () {})(),
    createClaudeHarnessStream: () => (async function* () {})(),
    parseConfiguredContextWindowFromModelId: () => undefined,
    buildUserMcpServers: () => ({}),
    boundaryFs: boundaryFsAdapter,
  }
}

const BASE_ARGS: StartClaudeSessionArgs = {
  codeMode: false,
  projectId: "proj-1",
  localPath: "/tmp/test",
  model: "claude-opus-4-5",
  planMode: false,
  sessionToken: null,
  forkSession: false,
  oauthToken: null,
  onToolRequest: async () => null,
}

const OAUTH_SERVER: McpServerConfig = {
  id: "srv-1",
  name: "remote",
  enabled: true,
  transport: "http",
  url: "https://mcp.example.test/mcp",
  headers: {},
  createdAt: "2026-12-01T00:00:00.000Z",
  updatedAt: "2026-12-01T00:00:00.000Z",
  lastTest: { status: "untested" },
}

beforeEach(() => {
  mockQueryFn = defaultFakeQ
  capturedQueryArgs = undefined
  permissionModesSet = []
  flagSettingsApplied = []
  mcpServersSet = []
})

describe("startClaudeSession", () => {
  test("returned handle has provider = 'claude'", async () => {
    const handle = await startClaudeSession(BASE_ARGS, makeFakeDeps())
    expect(handle.provider).toBe("claude")
  })

  test("returned handle exposes stream as async iterable", async () => {
    const handle = await startClaudeSession(BASE_ARGS, makeFakeDeps())
    expect(handle.stream).toBeDefined()
    expect(typeof handle.stream[Symbol.asyncIterator]).toBe("function")
  })

  test("interrupt() stops the running Claude turn", async () => {
    let interrupted = false
    mockQueryFn = () => ({ ...defaultFakeQ(), interrupt: async () => { interrupted = true } })
    const handle = await startClaudeSession(BASE_ARGS, makeFakeDeps())
    await handle.interrupt()
    expect(interrupted).toBe(true)
  })

  test("setModel() switches the model of the live Claude process", async () => {
    const modelsSet: (string | undefined)[] = []
    mockQueryFn = () => ({ ...defaultFakeQ(), setModel: async (model) => { modelsSet.push(model) } })
    const handle = await startClaudeSession(BASE_ARGS, makeFakeDeps())
    await handle.setModel("claude-sonnet-4-5")
    expect(modelsSet).toEqual(["claude-sonnet-4-5"])
  })

  test("handle has no pushChannelPrompt when keepAlive is not set", async () => {
    const handle = await startClaudeSession(BASE_ARGS, makeFakeDeps())
    expect(handle.pushChannelPrompt).toBeUndefined()
  })

  test("handle exposes pushChannelPrompt when keepAlive: true", async () => {
    const handle = await startClaudeSession({ ...BASE_ARGS, keepAlive: true }, makeFakeDeps())
    expect(typeof handle.pushChannelPrompt).toBe("function")
  })

  test("close() ends the Claude process and settles closed", async () => {
    let processEnded = false
    mockQueryFn = () => ({ ...defaultFakeQ(), close: () => { processEnded = true } })
    const handle = await startClaudeSession(BASE_ARGS, makeFakeDeps())
    handle.close()
    await handle.closed
    expect(processEnded).toBe(true)
  })

  test("getAccountInfo returns null when underlying accountInfo() throws", async () => {
    mockQueryFn = () => ({
      ...defaultFakeQ(),
      accountInfo: async () => { throw new Error("network error") },
    })
    const handle = await startClaudeSession(BASE_ARGS, makeFakeDeps())
    const info = await handle.getAccountInfo?.()
    expect(info).toBeNull()
  })

  test("custom MCP servers reach Claude Code over stdin, never on its command line", async () => {
    await startClaudeSession(BASE_ARGS, makeFakeDeps())
    const args = capturedQueryArgs as { options: { mcpServersDelivery?: string } }
    expect(args.options.mcpServersDelivery).toBe("initialize")
  })

  test("inline settings and the sandbox reach Claude Code over stdin, never on its command line", async () => {
    await startClaudeSession(BASE_ARGS, makeFakeDeps())
    const args = capturedQueryArgs as { options: { settingsDelivery?: string } }
    expect(args.options.settingsDelivery).toBe("initialize")
  })

  test("SDK options include the model passed to startClaudeSession", async () => {
    await startClaudeSession({ ...BASE_ARGS, model: "claude-sonnet-4-5" }, makeFakeDeps())
    const args = capturedQueryArgs as { options: { model: string } }
    expect(args.options.model).toBe("claude-sonnet-4-5")
  })

  test("SDK cwd equals localPath", async () => {
    await startClaudeSession({ ...BASE_ARGS, localPath: "/projects/myapp" }, makeFakeDeps())
    const args = capturedQueryArgs as { options: { cwd: string } }
    expect(args.options.cwd).toBe("/projects/myapp")
  })

  test("planMode:true maps to permissionMode 'plan'", async () => {
    await startClaudeSession({ ...BASE_ARGS, planMode: true }, makeFakeDeps())
    const args = capturedQueryArgs as { options: { permissionMode: string } }
    expect(args.options.permissionMode).toBe("plan")
  })

  test("a non-plan session runs in bypassPermissions and opts in to the SDK flag when bypass is allowed", async () => {
    await startClaudeSession({ ...BASE_ARGS, planMode: false }, makeFakeDeps(true))
    const args = capturedQueryArgs as { options: { permissionMode: string; allowDangerouslySkipPermissions?: boolean } }
    expect(args.options.permissionMode).toBe("bypassPermissions")
    expect(args.options.allowDangerouslySkipPermissions).toBe(true)
  })

  test("a non-plan session falls back to acceptEdits when bypass is not allowed", async () => {
    await startClaudeSession({ ...BASE_ARGS, planMode: false }, makeFakeDeps(false))
    const args = capturedQueryArgs as { options: { permissionMode: string; allowDangerouslySkipPermissions?: boolean } }
    expect(args.options.permissionMode).toBe("acceptEdits")
    expect(args.options.allowDangerouslySkipPermissions).toBeUndefined()
  })

  test("a plan session still opts in to the bypass flag so a later switch to bypass works", async () => {
    await startClaudeSession({ ...BASE_ARGS, planMode: true }, makeFakeDeps(true))
    const args = capturedQueryArgs as { options: { permissionMode: string; allowDangerouslySkipPermissions?: boolean } }
    expect(args.options.permissionMode).toBe("plan")
    expect(args.options.allowDangerouslySkipPermissions).toBe(true)
  })

  test("setPermissionMode switches between plan and the bypass or fallback mode", async () => {
    const bypass = await startClaudeSession(BASE_ARGS, makeFakeDeps(true))
    await bypass.setPermissionMode?.(true)
    await bypass.setPermissionMode?.(false)
    const fallback = await startClaudeSession(BASE_ARGS, makeFakeDeps(false))
    await fallback.setPermissionMode?.(false)
    expect(permissionModesSet).toEqual(["plan", "bypassPermissions", "acceptEdits"])
  })

  test("setEffort changes the running session's effort through the flag settings layer", async () => {
    const handle = await startClaudeSession(BASE_ARGS, makeFakeDeps())
    await handle.setEffort?.("low")
    await handle.setEffort?.("max")
    expect(flagSettingsApplied).toEqual([{ effortLevel: "low" }, { effortLevel: "max" }])
  })

  test("setEffort with no effort sends null, so the session goes back to the model's default", async () => {
    const handle = await startClaudeSession(BASE_ARGS, makeFakeDeps())
    await handle.setEffort?.(undefined)
    expect(flagSettingsApplied).toEqual([{ effortLevel: null }])
  })

  test("setEffort rejects when Claude Code refuses the change, so the caller can respawn", async () => {
    mockQueryFn = () => ({
      ...defaultFakeQ(),
      applyFlagSettings: async () => { throw new Error("would discard the flag settings layer") },
    })
    const handle = await startClaudeSession(BASE_ARGS, makeFakeDeps())
    await expect(handle.setEffort?.("low")).rejects.toThrow("would discard the flag settings layer")
  })

  test("setMcpBearers swaps the bearer on the running session, keeping the kanna server it started with", async () => {
    const handle = await startClaudeSession({ ...BASE_ARGS, customMcpServers: [OAUTH_SERVER], oauthBearers: new Map([["srv-1", "old"]]) }, { ...makeFakeDeps(), buildUserMcpServers })
    const started = capturedQueryArgs as { options: { mcpServers: Record<string, unknown> } }

    await handle.setMcpBearers?.(new Map([["srv-1", "new"]]))

    expect(mcpServersSet).toHaveLength(1)
    expect(mcpServersSet[0].kanna).toBe(started.options.mcpServers.kanna)
    expect(mcpServersSet[0].remote).toEqual({ type: "http", url: "https://mcp.example.test/mcp", headers: { Authorization: "Bearer new" } })
  })

  test("setMcpBearers rejects when Claude Code reports a server it could not reconnect, so the caller can fall back", async () => {
    mockQueryFn = () => ({
      ...defaultFakeQ(),
      setMcpServers: async (servers) => ({ added: Object.keys(servers), removed: [], errors: { remote: "HTTP 401" } }),
    })
    const handle = await startClaudeSession({ ...BASE_ARGS, customMcpServers: [OAUTH_SERVER] }, { ...makeFakeDeps(), buildUserMcpServers })

    await expect(handle.setMcpBearers?.(new Map([["srv-1", "new"]]))).rejects.toThrow("remote (HTTP 401)")
  })

  test("setMcpBearers resolves when the only server Claude Code could not reconnect carries no bearer", async () => {
    const LOCAL_SERVER: McpServerConfig = {
      id: "srv-2",
      name: "local",
      enabled: true,
      transport: "stdio",
      command: "/nonexistent/mcp-bin",
      args: [],
      env: {},
      createdAt: "2026-12-01T00:00:00.000Z",
      updatedAt: "2026-12-01T00:00:00.000Z",
      lastTest: { status: "untested" },
    }
    mockQueryFn = () => ({
      ...defaultFakeQ(),
      setMcpServers: async (servers) => ({ added: Object.keys(servers), removed: [], errors: { local: "ENOENT" } }),
    })
    const handle = await startClaudeSession({ ...BASE_ARGS, customMcpServers: [OAUTH_SERVER, LOCAL_SERVER] }, { ...makeFakeDeps(), buildUserMcpServers })

    await expect(handle.setMcpBearers?.(new Map([["srv-1", "new"]]))).resolves.toBeUndefined()
  })

  test("codeMode:true passes the Code Mode env through the SDK settings option", async () => {
    await startClaudeSession({ ...BASE_ARGS, codeMode: true }, makeFakeDeps())
    const args = capturedQueryArgs as { options: { settings?: unknown } }
    expect(args.options.settings).toEqual({ env: { CLAUDE_CODE_EXPERIMENTAL_CODE_MODE: "1" } })
  })

  test("codeMode:false passes no settings option", async () => {
    await startClaudeSession({ ...BASE_ARGS, codeMode: false }, makeFakeDeps())
    const args = capturedQueryArgs as { options: Record<string, unknown> }
    expect("settings" in args.options).toBe(false)
  })

  test("an auto auto-compact window sends no autoCompactWindow, so the CLI picks its tuned window", async () => {
    await startClaudeSession({ ...BASE_ARGS, codeMode: true, autoCompactWindow: undefined }, makeFakeDeps())
    const args = capturedQueryArgs as { options: { settings?: Record<string, unknown> } }
    expect(args.options.settings).toBeDefined()
    expect(args.options.settings && "autoCompactWindow" in args.options.settings).toBe(false)
  })

  test("a configured auto-compact window reaches the CLI's flag-layer settings", async () => {
    await startClaudeSession({ ...BASE_ARGS, codeMode: false, autoCompactWindow: 600_000 }, makeFakeDeps())
    const args = capturedQueryArgs as { options: { settings?: unknown } }
    expect(args.options.settings).toEqual({ autoCompactWindow: 600_000 })
  })

  test("Code Mode and a configured auto-compact window are both sent; neither replaces the other", async () => {
    await startClaudeSession({ ...BASE_ARGS, codeMode: true, autoCompactWindow: 600_000 }, makeFakeDeps())
    const args = capturedQueryArgs as { options: { settings?: unknown } }
    expect(args.options.settings).toEqual({
      env: { CLAUDE_CODE_EXPERIMENTAL_CODE_MODE: "1" },
      autoCompactWindow: 600_000,
    })
  })

  test("the stream reads the CLI's auto-compact threshold and knows the configured window", async () => {
    let streamOptions: Parameters<StartClaudeSessionDeps["createClaudeHarnessStream"]>[1]
    mockQueryFn = () => ({
      ...defaultFakeQ(),
      getContextUsage: async (opts) => ({ autoCompactThreshold: opts?.detail === "summary" ? 567_000 : 0 }) as never,
    })
    await startClaudeSession({ ...BASE_ARGS, autoCompactWindow: 600_000 }, {
      ...makeFakeDeps(),
      createClaudeHarnessStream: (_q, options) => {
        streamOptions = options
        return (async function* () {})()
      },
    })
    expect(streamOptions?.autoCompactWindow).toBe(600_000)
    expect(await streamOptions?.readAutoCompactThreshold?.()).toBe(567_000)
  })

  function envOfSpawn(): NodeJS.ProcessEnv {
    return (capturedQueryArgs as { options: { env: NodeJS.ProcessEnv } }).options.env
  }

  const isolatedEnvDeps = (): StartClaudeSessionDeps => ({
    ...makeFakeDeps(),
    buildClaudeEnv: (env) => ({ ...env, CLAUDE_CODE_ADDITIONAL_DIRECTORIES_CLAUDE_MD: undefined }),
  })

  test("a multi-root spawn carries CLAUDE_CODE_ADDITIONAL_DIRECTORIES_CLAUDE_MD", async () => {
    await startClaudeSession(
      { ...BASE_ARGS, additionalDirectories: ["/projects/api"] },
      isolatedEnvDeps(),
    )
    expect(envOfSpawn().CLAUDE_CODE_ADDITIONAL_DIRECTORIES_CLAUDE_MD).toBe("1")
  })

  test("a solo spawn does not", async () => {
    await startClaudeSession(BASE_ARGS, isolatedEnvDeps())
    expect(envOfSpawn().CLAUDE_CODE_ADDITIONAL_DIRECTORIES_CLAUDE_MD).toBeUndefined()
  })

  test("every session of a chat uses that chat's own native task list, whatever the server inherited", async () => {
    const inheritedListDeps = (): StartClaudeSessionDeps => ({
      ...makeFakeDeps(),
      buildClaudeEnv: (env) => ({ ...env, CLAUDE_CODE_TASK_LIST_ID: "shared-by-accident" }),
    })
    await startClaudeSession({ ...BASE_ARGS, chatId: "chat-a" }, inheritedListDeps())
    const first = envOfSpawn().CLAUDE_CODE_TASK_LIST_ID
    await startClaudeSession({ ...BASE_ARGS, chatId: "chat-a", sessionToken: null }, inheritedListDeps())
    const afterClear = envOfSpawn().CLAUDE_CODE_TASK_LIST_ID
    await startClaudeSession({ ...BASE_ARGS, chatId: "chat-b" }, inheritedListDeps())
    const otherChat = envOfSpawn().CLAUDE_CODE_TASK_LIST_ID

    expect(first).toBe("kanna-chat-a")
    expect(afterClear).toBe(first)
    expect(otherChat).toBe("kanna-chat-b")
  })

  test("a session with no chat inherits no task list id", async () => {
    await startClaudeSession(BASE_ARGS, {
      ...makeFakeDeps(),
      buildClaudeEnv: (env) => ({ ...env, CLAUDE_CODE_TASK_LIST_ID: "shared-by-accident" }),
    })
    expect(envOfSpawn().CLAUDE_CODE_TASK_LIST_ID).toBeUndefined()
  })
})

describe("startClaudeSession compaction hooks", () => {
  type HookFn = (
    input: Record<string, string | undefined>,
    toolUseId: string | undefined,
    options: { signal: AbortSignal },
  ) => Promise<Record<string, never>>

  const hooksOf = (): Record<string, { hooks: HookFn[] }[]> | undefined =>
    (capturedQueryArgs as { options: { hooks?: Record<string, { hooks: HookFn[] }[]> } }).options.hooks

  const fire = async (event: "PreCompact" | "PostCompact", input: Record<string, string | undefined>) => {
    const hook = hooksOf()?.[event]?.[0]?.hooks?.[0]
    if (!hook) throw new Error(`no ${event} hook registered`)
    return hook(input, undefined, { signal: AbortSignal.timeout(1_000) })
  }

  test("no hooks are registered when the caller supplies no onCompaction", async () => {
    await startClaudeSession(BASE_ARGS, makeFakeDeps())
    expect(hooksOf()).toBeUndefined()
  })

  test("both compaction hooks are registered when onCompaction is supplied", async () => {
    await startClaudeSession({ ...BASE_ARGS, chatId: "chat-1", onCompaction: () => {} }, makeFakeDeps())
    expect(Object.keys(hooksOf() ?? {}).sort()).toEqual(["PostCompact", "PreCompact"])
  })

  test("PreCompact forwards the trigger and returns an empty output so compaction proceeds", async () => {
    const seen: CompactionEvent[] = []
    await startClaudeSession(
      { ...BASE_ARGS, chatId: "chat-1", onCompaction: (event) => seen.push(event) },
      makeFakeDeps(),
    )

    const output = await fire("PreCompact", { trigger: "auto", session_id: "sess-9" })

    expect(output).toEqual({})
    expect(seen).toEqual([{ phase: "pre", chatId: "chat-1", sessionId: "sess-9", trigger: "auto" }])
  })

  test("PostCompact forwards the generated summary", async () => {
    const seen: CompactionEvent[] = []
    await startClaudeSession(
      { ...BASE_ARGS, chatId: "chat-1", onCompaction: (event) => seen.push(event) },
      makeFakeDeps(),
    )

    const output = await fire("PostCompact", {
      trigger: "manual",
      session_id: "sess-9",
      compact_summary: "The task so far: wire the hooks.",
    })

    expect(output).toEqual({})
    expect(seen).toEqual([{
      phase: "post",
      chatId: "chat-1",
      sessionId: "sess-9",
      trigger: "manual",
      summary: "The task so far: wire the hooks.",
    }])
  })

  test("a compaction inside an SDK subagent is ignored, not attributed to the parent chat", async () => {
    const seen: CompactionEvent[] = []
    await startClaudeSession(
      { ...BASE_ARGS, chatId: "chat-1", onCompaction: (event) => seen.push(event) },
      makeFakeDeps(),
    )

    await fire("PreCompact", { trigger: "auto", session_id: "sess-9", agent_id: "worker-3" })
    await fire("PostCompact", { trigger: "auto", session_id: "sess-9", compact_summary: "x", agent_id: "worker-3" })

    expect(seen).toEqual([])
  })

  test("an unrecognized trigger is forwarded as undefined rather than invented", async () => {
    const seen: CompactionEvent[] = []
    await startClaudeSession(
      { ...BASE_ARGS, chatId: "chat-1", onCompaction: (event) => seen.push(event) },
      makeFakeDeps(),
    )

    await fire("PreCompact", { trigger: "sideways", session_id: "sess-9" })

    expect(seen[0]?.trigger).toBeUndefined()
  })

  test("a throwing onCompaction never rejects the hook, so compaction is not blocked", async () => {
    await startClaudeSession(
      { ...BASE_ARGS, chatId: "chat-1", onCompaction: () => { throw new Error("observer exploded") } },
      makeFakeDeps(),
    )

    expect(await fire("PreCompact", { trigger: "auto", session_id: "sess-9" })).toEqual({})
  })
})

describe("startClaudeSession loop guard", () => {
  type PreToolUseOutput = { hookSpecificOutput?: { permissionDecision?: string; permissionDecisionReason?: string } }
  type PreToolUseHook = (
    input: { hook_event_name: "PreToolUse"; tool_name: string; tool_input: object; session_id: string },
    toolUseId: string | undefined,
    options: { signal: AbortSignal },
  ) => Promise<PreToolUseOutput>

  const decisionFor = async (toolName: string) => {
    const matchers = (capturedQueryArgs as { options: { hooks?: { PreToolUse?: { hooks: PreToolUseHook[] }[] } } })
      .options.hooks?.PreToolUse ?? []
    for (const matcher of matchers) {
      for (const hook of matcher.hooks) {
        const output = await hook(
          { hook_event_name: "PreToolUse", tool_name: toolName, tool_input: {}, session_id: "sess-1" },
          "tool-use-1",
          { signal: AbortSignal.timeout(1_000) },
        )
        if (output.hookSpecificOutput?.permissionDecision) return output.hookSpecificOutput
      }
    }
    return undefined
  }

  test("an armed loop denies file edits and the subagent tool even though acceptEdits would auto-approve them", async () => {
    await startClaudeSession({ ...BASE_ARGS, chatId: "chat-1", isLoopArmed: () => true }, makeFakeDeps())

    for (const toolName of ["Edit", "Write", "NotebookEdit", "Task", "Agent"]) {
      const decision = await decisionFor(toolName)
      expect(decision?.permissionDecision).toBe("deny")
      expect(decision?.permissionDecisionReason).toContain("autonomous loop is armed")
    }
  })

  test("reading, running commands and delegating stay available while a loop is armed", async () => {
    await startClaudeSession({ ...BASE_ARGS, chatId: "chat-1", isLoopArmed: () => true }, makeFakeDeps())

    for (const toolName of ["Read", "Bash", "Grep", "mcp__kanna__delegate_subagent"]) {
      expect(await decisionFor(toolName)).toBeUndefined()
    }
  })

  test("the guard reads the loop state per call, so a loop armed mid-session blocks edits before any respawn", async () => {
    let armed = false
    await startClaudeSession({ ...BASE_ARGS, chatId: "chat-1", isLoopArmed: () => armed }, makeFakeDeps())

    expect(await decisionFor("Edit")).toBeUndefined()
    armed = true
    expect((await decisionFor("Edit"))?.permissionDecision).toBe("deny")
  })
})

describe("startClaudeSession system prompt", () => {
  type CapturedPrompt = { options: { systemPrompt: unknown } }

  test("a subagent's role is appended to the claude_code preset, so it keeps the environment block and tool guidance", async () => {
    await startClaudeSession({ ...BASE_ARGS, systemPromptAppend: "You are alpha." }, makeFakeDeps())
    const captured = capturedQueryArgs as CapturedPrompt
    expect(captured.options.systemPrompt).toEqual({ type: "preset", preset: "claude_code", append: "You are alpha." })
  })
})

describe("startClaudeSession live streaming options", () => {
  type CapturedOptions = { options: { includePartialMessages?: boolean; extraArgs?: Record<string, string | null> } }

  test("a main chat session streams partial messages and asks for summarized thinking", async () => {
    await startClaudeSession({ ...BASE_ARGS, streamLiveBlocks: true }, makeFakeDeps())
    const captured = capturedQueryArgs as CapturedOptions
    expect(captured.options.includePartialMessages).toBe(true)
    expect(captured.options.extraArgs).toEqual({ "thinking-display": "summarized", "replay-user-messages": null })
  })

  test("a session that does not opt in does not stream partial messages", async () => {
    await startClaudeSession(BASE_ARGS, makeFakeDeps())
    const captured = capturedQueryArgs as CapturedOptions
    expect(captured.options.includePartialMessages).toBeUndefined()
    expect(captured.options.extraArgs).toEqual({ "thinking-display": "summarized", "replay-user-messages": null })
  })
})

describe("startClaudeSession prompt delivery", () => {
  const PROMPT_ID = "0b5f4f0e-0000-4000-8000-000000000001"

  function pushedMessages(): unknown[] {
    const captured = capturedQueryArgs as { prompt: FakeQueue<unknown> }
    return captured.prompt.pushedItems
  }

  test("a sent prompt reaches Claude's input queue with the resumed session's id", async () => {
    const handle = await startClaudeSession({ ...BASE_ARGS, sessionToken: "tok-1" }, makeFakeDeps())

    await handle.sendPrompt("hi")

    expect(pushedMessages()).toEqual([
      { type: "user", message: { role: "user", content: "hi" }, parent_tool_use_id: null, session_id: "tok-1" },
    ])
  })

  test("an injected prompt is pushed into the open input queue under the id Kanna will wait for", async () => {
    const handle = await startClaudeSession({ ...BASE_ARGS, sessionToken: "tok-1" }, makeFakeDeps())

    expect(handle.injectPrompt?.(PROMPT_ID, "peer text")).toBe(true)

    expect(pushedMessages()).toEqual([
      { type: "user", message: { role: "user", content: "peer text" }, parent_tool_use_id: null, session_id: "tok-1", uuid: PROMPT_ID },
    ])
  })

  test("an id the CLI could not echo back as a uuid is refused and nothing is pushed", async () => {
    const handle = await startClaudeSession(BASE_ARGS, makeFakeDeps())

    expect(handle.injectPrompt?.("not-a-uuid", "peer text")).toBe(false)

    expect(pushedMessages()).toEqual([])
  })
})


describe("startClaudeSession boundary", () => {
  type GuardOutput = { hookSpecificOutput?: { permissionDecision?: string; permissionDecisionReason?: string } }
  type GuardHook = (
    input: { hook_event_name: "PreToolUse"; tool_name: string; tool_input: object; session_id: string; cwd: string },
    toolUseId: string | undefined,
    options: { signal: AbortSignal },
  ) => Promise<GuardOutput>
  type SessionOptions = {
    permissionMode: string
    allowDangerouslySkipPermissions?: boolean
    sandbox?: {
      enabled?: boolean
      failIfUnavailable?: boolean
      autoAllowBashIfSandboxed?: boolean
      allowUnsandboxedCommands?: boolean
      filesystem?: { allowWrite?: string[]; denyRead?: string[]; allowRead?: string[] }
      network?: { allowedDomains?: string[]; strictAllowlist?: boolean }
    }
    hooks?: { PreToolUse?: { hooks: GuardHook[] }[] }
    env?: Record<string, string | undefined>
    additionalDirectories?: string[]
    settings?: { permissions?: { blockWritesOutsideWorkingDirectories?: boolean; workingDirectoriesAsGiven?: string[] } }
  }

  const tempDirs: string[] = []
  afterEach(async () => {
    await Promise.all(tempDirs.splice(0).map((dir) => rm(dir, { recursive: true, force: true })))
  })

  const sessionOptions = () => (capturedQueryArgs as { options: SessionOptions }).options

  async function makeWorkspace() {
    const base = await mkdtemp(join(tmpdir(), "kanna-boundary-"))
    tempDirs.push(base)
    const project = join(base, "project")
    const outside = join(base, "outside")
    await mkdir(project)
    await mkdir(outside)
    await symlink(outside, join(project, "link"))
    await symlink(join(outside, "missing.txt"), join(project, "dangling"))
    return { project, outside }
  }

  async function decide(toolName: string, toolInput: object, cwd: string) {
    for (const matcher of sessionOptions().hooks?.PreToolUse ?? []) {
      for (const hook of matcher.hooks) {
        const output = await hook(
          { hook_event_name: "PreToolUse", tool_name: toolName, tool_input: toolInput, session_id: "sess-1", cwd },
          "tool-use-1",
          { signal: AbortSignal.timeout(1_000) },
        )
        if (output.hookSpecificOutput?.permissionDecision) return output.hookSpecificOutput
      }
    }
    return undefined
  }

  async function startInWorkspace(extra: Partial<StartClaudeSessionArgs> = {}, bypassAllowed = true) {
    const { project, outside } = await makeWorkspace()
    const boundary = workspaceBoundary(WORKSPACE_HARNESS, { projectRoot: project, cwd: project, additionalDirectories: [] })
    await startClaudeSession({ ...BASE_ARGS, localPath: project, boundary: boundary ?? undefined, ...extra }, makeFakeDeps(bypassAllowed))
    return { project, outside }
  }

  test("a session with no boundary keeps today's options: bypass permissions and no sandbox", async () => {
    await startClaudeSession(BASE_ARGS, makeFakeDeps(true))

    expect(sessionOptions().permissionMode).toBe("bypassPermissions")
    expect(sessionOptions().allowDangerouslySkipPermissions).toBe(true)
    expect(sessionOptions().sandbox).toBeUndefined()
    expect(sessionOptions().env?.CLAUDE_CODE_STARTUP_FAILURE_RESULTS).toBeUndefined()
    expect(sessionOptions().settings).toBeUndefined()
    expect(sessionOptions().additionalDirectories).toBeUndefined()
  })

  test("a workspace boundary asks for acceptEdits and never opts in to skipping permissions, even where bypass is allowed", async () => {
    await startInWorkspace()

    expect(sessionOptions().permissionMode).toBe("acceptEdits")
    expect(sessionOptions().allowDangerouslySkipPermissions).toBeUndefined()
  })

  test("a workspace boundary keeps plan mode, and leaving it returns to acceptEdits rather than bypass", async () => {
    const { project } = await makeWorkspace()
    const boundary = workspaceBoundary(WORKSPACE_HARNESS, { projectRoot: project, cwd: project, additionalDirectories: [] })
    const handle = await startClaudeSession({ ...BASE_ARGS, localPath: project, planMode: true, boundary: boundary ?? undefined }, makeFakeDeps(true))
    await handle.setPermissionMode?.(false)

    expect(sessionOptions().permissionMode).toBe("plan")
    expect(permissionModesSet).toEqual(["acceptEdits"])
  })

  test("a workspace boundary turns the SDK sandbox on, refuses to run without it, and bounds writes to the project", async () => {
    const { project } = await startInWorkspace()
    const { sandbox } = sessionOptions()

    expect(sandbox).toMatchObject({
      enabled: true,
      failIfUnavailable: true,
      autoAllowBashIfSandboxed: true,
      allowUnsandboxedCommands: false,
    })
    expect(sandbox?.filesystem?.allowWrite).toContain(project)
    expect(sandbox?.network).toBeUndefined()
    expect(sessionOptions().env?.CLAUDE_CODE_STARTUP_FAILURE_RESULTS).toBe("1")
  })

  test("a network allowlist reaches the sandbox as a strict list", async () => {
    const { project } = await makeWorkspace()
    const profile = { ...WORKSPACE_HARNESS, network: "allowlist" as const, allowedDomains: ["github.com"] }
    const boundary = workspaceBoundary(profile, { projectRoot: project, cwd: project, additionalDirectories: [] })
    await startClaudeSession({ ...BASE_ARGS, localPath: project, boundary: boundary ?? undefined }, makeFakeDeps())

    expect(sessionOptions().sandbox?.network).toEqual({ allowedDomains: ["github.com"], strictAllowlist: true })
  })

  test("the path guard allows every file tool inside the allowed paths, including a new file in a new folder", async () => {
    const { project } = await startConfinedToProject()

    for (const [tool, input] of [
      ["Edit", { file_path: join(project, "a.ts") }],
      ["Write", { file_path: join(project, "new", "deep", "b.ts") }],
      ["MultiEdit", { file_path: "relative.ts" }],
      ["NotebookEdit", { notebook_path: join(project, "n.ipynb") }],
    ] as const) {
      expect(await decide(tool, input, project)).toBeUndefined()
    }
  })

  test("a workspace boundary bounds file writes with Claude Code's own write block, which spares the session's plan file", async () => {
    const { project, outside } = await startInWorkspace()
    const permissions = sessionOptions().settings?.permissions

    expect(permissions?.blockWritesOutsideWorkingDirectories).toBe(true)
    expect(permissions?.workingDirectoriesAsGiven).toContain(await realpath(project))
    expect(sessionOptions().additionalDirectories).toContain(join(project, "..", ".kanna-worktrees", "project"))
    expect(await decide("Edit", { file_path: join(outside, "secret.txt") }, project)).toBeUndefined()
    expect(await decide("Write", { file_path: join(homedir(), ".claude", "plans", "quiet-river.md") }, project)).toBeUndefined()
  })

  async function startConfinedToProject() {
    const { project, outside } = await makeWorkspace()
    await startClaudeSession({ ...BASE_ARGS, localPath: project, boundary: confinedBoundary(FULL_ACCESS_HARNESS, [project]) }, makeFakeDeps())
    return { project, outside }
  }

  test("the path guard denies an edit outside the allowed paths and names the boundary and the allowed roots", async () => {
    const { project, outside } = await startConfinedToProject()

    const decision = await decide("Edit", { file_path: join(outside, "secret.txt") }, project)

    expect(decision?.permissionDecision).toBe("deny")
    expect(decision?.permissionDecisionReason).toContain("allowed paths")
    expect(decision?.permissionDecisionReason).toContain(project)
  })

  test("the path guard denies every file tool a target outside the allowed paths", async () => {
    const { project, outside } = await startConfinedToProject()

    for (const [tool, input] of [
      ["Edit", { file_path: join(outside, "target") }],
      ["Write", { file_path: join(outside, "target") }],
      ["MultiEdit", { file_path: join("..", "outside", "target") }],
      ["NotebookEdit", { notebook_path: join(outside, "target") }],
    ] as const) {
      const decision = await decide(tool, input, project)
      expect({ tool, permission: decision?.permissionDecision }).toEqual({ tool, permission: "deny" })
      expect(decision?.permissionDecisionReason).toContain(join(await realpath(outside), "target"))
    }
  })

  test("the path guard denies a path that climbs out of the allowed paths with ..", async () => {
    const { project } = await startConfinedToProject()

    const decision = await decide("Write", { file_path: join(project, "..", "escaped.txt") }, project)

    expect(decision?.permissionDecision).toBe("deny")
  })

  test("the path guard denies a new file created through a symlinked folder that leads outside", async () => {
    const { project } = await startConfinedToProject()

    const decision = await decide("Write", { file_path: join(project, "link", "planted.txt") }, project)

    expect(decision?.permissionDecision).toBe("deny")
  })

  test("the path guard denies a write through a dangling symlink, which would create its target outside", async () => {
    const { project } = await startConfinedToProject()

    const decision = await decide("Write", { file_path: join(project, "dangling") }, project)

    expect(decision?.permissionDecision).toBe("deny")
  })

  test("the write guard lets reads and commands through, which the sandbox owns", async () => {
    const { project, outside } = await startInWorkspace()

    expect(await decide("Read", { file_path: join(outside, "secret.txt") }, project)).toBeUndefined()
    expect(await decide("Bash", { command: "ls" }, project)).toBeUndefined()
  })

  test("a stack root next to the project is writable", async () => {
    const { project, outside } = await makeWorkspace()
    const boundary = workspaceBoundary(WORKSPACE_HARNESS, { projectRoot: project, cwd: project, additionalDirectories: [outside] })
    await startClaudeSession({ ...BASE_ARGS, localPath: project, boundary: boundary ?? undefined }, makeFakeDeps())

    expect(await decide("Write", { file_path: join(outside, "from-stack.txt") }, project)).toBeUndefined()
    expect(sessionOptions().sandbox?.filesystem?.allowWrite).toContain(outside)
    expect(sessionOptions().additionalDirectories).toContain(outside)
    expect(sessionOptions().settings?.permissions?.workingDirectoriesAsGiven).toContain(await realpath(outside))
  })

  test("with a network allowlist, WebFetch to a listed or wildcard domain passes and any other host is denied", async () => {
    const { project } = await makeWorkspace()
    const profile = { ...WORKSPACE_HARNESS, network: "allowlist" as const, allowedDomains: ["github.com", "*.npmjs.org"] }
    const boundary = workspaceBoundary(profile, { projectRoot: project, cwd: project, additionalDirectories: [] })
    await startClaudeSession({ ...BASE_ARGS, localPath: project, boundary: boundary ?? undefined }, makeFakeDeps())

    expect(await decide("WebFetch", { url: "https://github.com/x/y" }, project)).toBeUndefined()
    expect(await decide("WebFetch", { url: "https://registry.npmjs.org/p" }, project)).toBeUndefined()
    expect((await decide("WebFetch", { url: "https://evil.example.com/" }, project))?.permissionDecision).toBe("deny")
    expect((await decide("WebFetch", { url: "https://github.com.evil.example/" }, project))?.permissionDecision).toBe("deny")
  })

  test("a path-confined boundary confines reads as well as writes, and applies even when the project has full access", async () => {
    const { project, outside } = await makeWorkspace()
    const allowed = join(project, "src")
    await mkdir(allowed)
    const boundary = confinedBoundary(FULL_ACCESS_HARNESS, [allowed])
    await startClaudeSession({ ...BASE_ARGS, localPath: project, boundary, restrictedAllowedPaths: [allowed] }, makeFakeDeps(true))

    expect(sessionOptions().permissionMode).toBe("acceptEdits")
    expect(sessionOptions().sandbox?.filesystem?.allowWrite).toContain(allowed)
    expect(sessionOptions().sandbox?.filesystem?.allowRead).toContain(allowed)
    expect(sessionOptions().sandbox?.filesystem?.denyRead).toEqual([homedir()])
    expect(sessionOptions().settings).toBeUndefined()
    expect(await decide("Read", { file_path: join(allowed, "a.ts") }, project)).toBeUndefined()
    expect(await decide("Edit", { file_path: join(allowed, "a.ts") }, project)).toBeUndefined()
    expect((await decide("Read", { file_path: join(outside, "secret.txt") }, project))?.permissionDecision).toBe("deny")
    expect((await decide("Edit", { file_path: join(project, "root.ts") }, project))?.permissionDecision).toBe("deny")
  })

  test("a confined Grep or Glob with no path is judged by where it would search from", async () => {
    const { project } = await makeWorkspace()
    const allowed = join(project, "src")
    await mkdir(allowed)
    const boundary = confinedBoundary(FULL_ACCESS_HARNESS, [allowed])
    await startClaudeSession({ ...BASE_ARGS, localPath: project, boundary }, makeFakeDeps())

    expect((await decide("Grep", { pattern: "x" }, project))?.permissionDecision).toBe("deny")
    expect(await decide("Grep", { pattern: "x" }, allowed)).toBeUndefined()
    expect(await decide("Glob", { pattern: "**/*.ts" }, allowed)).toBeUndefined()
    expect((await decide("Glob", { pattern: "/etc/**/*.conf" }, allowed))?.permissionDecision).toBe("deny")
  })
})
