import { describe, expect, test } from "vite-plus/test"
import { FULL_ACCESS_HARNESS, WORKSPACE_HARNESS } from "#shared/harness-profile.ts"
import {
  buildUserMcpServers,
  buildTaskNotification,
  resolveChatHarness,
  resolveSpawnPaths,
  resolveBoundProjects,
  claudeToolOptions,
} from "#server/claude-session-config.ts"
import type { McpServerConfig } from "#shared/types.ts"
import type { BackgroundRunOutcome } from "#server/subagent-orchestrator.ts"


function makeStdioServer(overrides: Partial<McpServerConfig & { enabled: boolean }> = {}): McpServerConfig {
  return {
    id: "srv-1",
    name: "my-server",
    enabled: true,
    createdAt: "2024-01-01T00:00:00Z",
    updatedAt: "2024-01-01T00:00:00Z",
    lastTest: { status: "untested" },
    transport: "stdio",
    command: "/usr/bin/node",
    args: ["server.js"],
    env: {},
    ...overrides,
  } as McpServerConfig
}

function makeHttpServer(overrides: Partial<Record<string, unknown>> = {}): McpServerConfig {
  return {
    id: "srv-2",
    name: "http-server",
    enabled: true,
    createdAt: "2024-01-01T00:00:00Z",
    updatedAt: "2024-01-01T00:00:00Z",
    lastTest: { status: "untested" },
    transport: "http",
    url: "https://example.com/mcp",
    headers: {},
    ...overrides,
  } as McpServerConfig
}


describe("buildUserMcpServers", () => {
  test("skips disabled servers", () => {
    const server = makeStdioServer({ enabled: false })
    const result = buildUserMcpServers([server])
    expect(Object.keys(result)).toHaveLength(0)
  })

  test("skips servers named KANNA_MCP_SERVER_NAME ('kanna')", () => {
    const server = makeStdioServer({ name: "kanna" })
    const result = buildUserMcpServers([server])
    expect(Object.keys(result)).toHaveLength(0)
  })

  test("maps stdio servers correctly", () => {
    const server = makeStdioServer({ command: "/usr/bin/python3", args: ["-m", "mcp"], env: { FOO: "bar" }, cwd: "/tmp" })
    const result = buildUserMcpServers([server])
    expect(result["my-server"]).toEqual({
      type: "stdio",
      command: "/usr/bin/python3",
      args: ["-m", "mcp"],
      env: { FOO: "bar" },
      cwd: "/tmp",
    })
  })

  test("stdio server without cwd omits cwd field", () => {
    const server = makeStdioServer({ command: "/bin/sh", args: [], env: {} })
    const result = buildUserMcpServers([server])
    expect(result["my-server"]).not.toHaveProperty("cwd")
  })

  test("injects Bearer token for oauth network servers", () => {
    const server = makeHttpServer({ id: "srv-2", headers: { "X-Custom": "val" } })
    const bearers = new Map([["srv-2", "tok-abc"]])
    const result = buildUserMcpServers([server], bearers)
    expect(result["http-server"]).toEqual({
      type: "http",
      url: "https://example.com/mcp",
      headers: { "X-Custom": "val", Authorization: "Bearer tok-abc" },
    })
  })

  test("network server without oauth bearer keeps original headers", () => {
    const server = makeHttpServer({ headers: { Accept: "application/json" } })
    const result = buildUserMcpServers([server])
    expect(result["http-server"]).toEqual({
      type: "http",
      url: "https://example.com/mcp",
      headers: { Accept: "application/json" },
    })
  })
})


describe("resolveSpawnPaths", () => {
  test("returns fallback path when chat has no stackBindings", () => {
    const chat = { id: "chat-1", stackBindings: undefined }
    const result = resolveSpawnPaths(chat, "/projects/myrepo")
    expect(result).toEqual({ cwd: "/projects/myrepo", additionalDirectories: [] })
  })

  test("returns fallback path when stackBindings is empty", () => {
    const chat = { id: "chat-1", stackBindings: [] }
    const result = resolveSpawnPaths(chat, "/projects/myrepo")
    expect(result).toEqual({ cwd: "/projects/myrepo", additionalDirectories: [] })
  })

  test("returns primary worktree + additionalDirectories for a chat bound to several projects", () => {
    const chat = {
      id: "chat-2",
      stackBindings: [
        { role: "primary" as const, worktreePath: "/wt/main", projectId: "p1" },
        { role: "additional" as const, worktreePath: "/wt/extra", projectId: "p2" },
      ],
    }
    const result = resolveSpawnPaths(chat, "/fallback")
    expect(result).toEqual({ cwd: "/wt/main", additionalDirectories: ["/wt/extra"] })
  })

  test("throws when stackBindings has no primary binding", () => {
    const chat = {
      id: "chat-3",
      stackBindings: [
        { role: "additional" as const, worktreePath: "/wt/extra", projectId: "p2" },
      ],
    }
    expect(() => resolveSpawnPaths(chat, "/fallback")).toThrow("no primary")
  })
})


describe("resolveBoundProjects", () => {
  test("returns empty list for solo chat (no stackBindings)", () => {
    const chat = { stackBindings: undefined }
    const result = resolveBoundProjects(chat, () => undefined)
    expect(result).toEqual([])
  })

  test("returns empty list when stackBindings is empty array", () => {
    const chat = { stackBindings: [] }
    const result = resolveBoundProjects(chat, () => undefined)
    expect(result).toEqual([])
  })

  test("resolves project titles via lookup", () => {
    const chat = {
      stackBindings: [
        { role: "primary" as const, worktreePath: "/wt/main", projectId: "p1" },
      ],
    }
    const result = resolveBoundProjects(chat, (id) => (id === "p1" ? { title: "My Project", active: true } : undefined))
    expect(result).toEqual([
      { projectId: "p1", projectTitle: "My Project", worktreePath: "/wt/main", role: "primary", projectStatus: "active" },
    ])
  })

  test("falls back to (missing) when project not found", () => {
    const chat = {
      stackBindings: [
        { role: "primary" as const, worktreePath: "/wt/main", projectId: "gone" },
      ],
    }
    const result = resolveBoundProjects(chat, () => undefined)
    expect(result[0]).toMatchObject({ projectTitle: "(missing)", projectStatus: "missing" })
  })
})


describe("buildTaskNotification", () => {
  test("includes result body when includeResult is true (completed)", () => {
    const outcome: BackgroundRunOutcome = { status: "completed", runId: "run-1", text: "all done", durationMs: 1_000 }
    const xml = buildTaskNotification("run-1", outcome, { includeResult: true })
    expect(xml).toContain("<result>all done</result>")
    expect(xml).toContain("<status>completed</status>")
    expect(xml).toContain("<task-id>run-1</task-id>")
  })

  test("a finished run's notification says how long it ran", () => {
    const outcome: BackgroundRunOutcome = { status: "completed", runId: "run-1", text: "all done", durationMs: 252_000 }
    expect(buildTaskNotification("run-1", outcome, { includeResult: false })).toContain("ran 4m 12s")
  })

  test("omits result body when includeResult is false", () => {
    const outcome: BackgroundRunOutcome = { status: "completed", runId: "run-1", text: "all done", durationMs: 1_000 }
    const xml = buildTaskNotification("run-1", outcome, { includeResult: false })
    expect(xml).not.toContain("<result>")
    expect(xml).toContain("<status>completed</status>")
  })

  test("includes error message in result section for failed outcome with includeResult true", () => {
    const outcome: BackgroundRunOutcome = {
      status: "failed",
      runId: "run-2",
      errorCode: "TIMEOUT",
      errorMessage: "timed out after 600s",
      durationMs: 252_000,
    }
    const xml = buildTaskNotification("run-2", outcome, { includeResult: true })
    expect(xml).toContain("<status>failed</status>")
    expect(xml).toContain("<result>timed out after 600s</result>")
    expect(xml).toContain("ran 4m 12s")
  })

  test("truncates long result body at 4000 chars", () => {
    const longText = "x".repeat(5_000)
    const outcome: BackgroundRunOutcome = { status: "completed", runId: "run-3", text: longText, durationMs: 1_000 }
    const xml = buildTaskNotification("run-3", outcome, { includeResult: true })
    expect(xml).toContain("chars truncated")
    const match = xml.match(/<result>([\s\S]*?)<\/result>/)
    expect(match).not.toBeNull()
    expect((match?.[1] ?? "").length).toBeLessThan(4_100)
  })

  test("a truncated result keeps its opening and its final summary, dropping the middle", () => {
    const opening = "Reading the plan and locating the symbols to move."
    const narration = "Now let me look at the next helper. ".repeat(300)
    const summary = "FINAL SUMMARY: extracted 4 helpers, 12 targeted tests pass, lint and typecheck clean."
    const body = `${opening}\n${narration}\n${summary}`
    const outcome: BackgroundRunOutcome = { status: "completed", runId: "run-4", text: body, durationMs: 1_000 }
    const xml = buildTaskNotification("run-4", outcome, { includeResult: true })
    const result = xml.match(/<result>([\s\S]*?)<\/result>/)?.[1] ?? ""
    expect(result.startsWith(opening)).toBe(true)
    expect(result.endsWith(summary)).toBe(true)
    expect(result).toContain(`[... ${body.length - 4_000} chars truncated ...]`)
    expect(result.length).toBeLessThan(4_100)
  })

  test("a body exactly at the cap is passed through untouched", () => {
    const body = "y".repeat(4_000)
    const outcome: BackgroundRunOutcome = { status: "completed", runId: "run-5", text: body, durationMs: 1_000 }
    const xml = buildTaskNotification("run-5", outcome, { includeResult: true })
    expect(xml).toContain(`<result>${body}</result>`)
    expect(xml).not.toContain("truncated")
  })
})


describe("claudeToolOptions", () => {
  const TASK_TOOLS = ["TaskCreate", "TaskUpdate", "TaskGet", "TaskList"]
  const KANNA_OWNED = ["CronCreate", "CronDelete", "CronList", "ScheduleWakeup", "PushNotification", "RemoteTrigger", "SendToProject", "SendToProjectContext", "ListAgents"]

  test("a chat gets the CLI's claude_code preset, so a tool the CLI adds later (ToolSearch was one) reaches it without a Kanna change", () => {
    expect(claudeToolOptions({ pathConfined: false, loopBlocked: [] }).tools).toEqual({ type: "preset", preset: "claude_code" })
  })

  test("adds Grep, Glob and the Task tools the preset leaves out, which search and the task card rely on", () => {
    const { allowedTools } = claudeToolOptions({ pathConfined: false, loopBlocked: [] })
    expect(allowedTools).toEqual(expect.arrayContaining(["Grep", "Glob", ...TASK_TOOLS]))
  })

  test("denies the CLI's own scheduler, push and cross-project messaging, which would bypass Kanna's cron, push and peer chats", () => {
    const { disallowedTools } = claudeToolOptions({ pathConfined: false, loopBlocked: [] })
    expect(disallowedTools).toEqual(expect.arrayContaining(KANNA_OWNED))
  })

  test("an armed loop's denials join the Kanna-owned ones", () => {
    const { disallowedTools } = claudeToolOptions({ pathConfined: false, loopBlocked: ["Edit", "Agent"] })
    expect(disallowedTools).toEqual(expect.arrayContaining(["Edit", "Agent", ...KANNA_OWNED]))
  })

  test("a path-confined chat keeps the preset's Read, Edit and Bash, which its sandbox and path guard confine, but loses the tools the guard cannot see", () => {
    const { tools, disallowedTools } = claudeToolOptions({ pathConfined: true, loopBlocked: [] })
    expect(tools).toEqual({ type: "preset", preset: "claude_code" })
    expect(disallowedTools).toEqual(expect.arrayContaining(["LSP", "Monitor", ...KANNA_OWNED]))
    expect(["Read", "Edit", "Write", "Bash"].filter((tool) => disallowedTools?.includes(tool))).toEqual([])
  })

  test("a chat that is not path-confined keeps LSP and Monitor", () => {
    const { disallowedTools } = claudeToolOptions({ pathConfined: false, loopBlocked: [] })
    expect(disallowedTools).not.toContain("LSP")
    expect(disallowedTools).not.toContain("Monitor")
  })
})

describe("resolveChatHarness", () => {
  const WORKSPACE = { ...WORKSPACE_HARNESS, network: "allowlist" as const, allowedDomains: ["github.com"] }
  const projects = new Map([["full", { harness: FULL_ACCESS_HARNESS }], ["locked", { harness: WORKSPACE }], ["legacy", {}]])
  const lookup = (id: string) => projects.get(id)

  test("a chat uses its own project's profile, and a project with none is full access", () => {
    expect(resolveChatHarness({ projectId: "locked" }, lookup)).toEqual(WORKSPACE)
    expect(resolveChatHarness({ projectId: "legacy" }, lookup)).toEqual(FULL_ACCESS_HARNESS)
  })

  test("a full-access project's chat is still confined when any project bound to it is, so the stricter boundary wins", () => {
    const bindings = [
      { projectId: "full", worktreePath: "/w/full", role: "primary" as const },
      { projectId: "locked", worktreePath: "/w/locked", role: "additional" as const },
    ]

    const harness = resolveChatHarness({ projectId: "full", stackBindings: bindings }, lookup)

    expect(harness.boundary).toBe("workspace")
    expect(harness.allowedDomains).toEqual(["github.com"])
  })
})
