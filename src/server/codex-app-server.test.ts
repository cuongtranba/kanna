import { describe, expect, test } from "vite-plus/test"
import type { JsonValue } from "#shared/json.ts"
import { EventEmitter } from "node:events"
import { PassThrough } from "node:stream"
import { mkdtempSync, rmSync, writeFileSync, existsSync, readFileSync } from "node:fs"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { CodexAppServerManager, normalizeCodexTokenUsage, type CodexSessionScope } from "#server/codex-app-server.ts"
import type { CustomMcpServerGrant } from "#server/claude-session-config-helpers.ts"
import type { McpServerConfig } from "#shared/types.ts"

class FakeCodexProcess extends EventEmitter {
  readonly stdin = new PassThrough()
  readonly stdout = new PassThrough()
  readonly stderr = new PassThrough()
  readonly messages: unknown[] = []
  killed = false

  constructor(
    private readonly onMessage?: (message: any, process: FakeCodexProcess) => void
  ) {
    super()
    let buffer = ""
    this.stdin.on("data", (chunk) => {
      buffer += chunk.toString()
      const lines = buffer.split("\n")
      buffer = lines.pop() ?? ""
      for (const line of lines) {
        if (!line.trim()) continue
        const message = JSON.parse(line)
        this.messages.push(message)
        this.onMessage?.(message, this)
      }
    })
  }

  kill() {
    this.killed = true
    this.emit("close", 0)
  }

  writeServerMessage(message: unknown) {
    this.stdout.write(`${JSON.stringify(message)}\n`)
  }

  writeStderr(message: string) {
    this.stderr.write(`${message}\n`)
  }

  closeWithCode(code: number) {
    this.emit("close", code)
  }
}

async function collectStream(stream: AsyncIterable<any>) {
  const items: any[] = []
  for await (const item of stream) {
    items.push(item)
  }
  return items
}

describe("CodexAppServerManager", () => {
  test("initializes app-server and starts a fresh thread", async () => {
    const process = new FakeCodexProcess((message, child) => {
      if (message.method === "initialize") {
        child.writeServerMessage({ id: message.id, result: { userAgent: "codex-test" } })
      } else if (message.method === "thread/start") {
        child.writeServerMessage({
          id: message.id,
          result: { thread: { id: "thread-1" }, model: "gpt-5.4", reasoningEffort: "high" },
        })
      }
    })

    const manager = new CodexAppServerManager({
      spawnProcess: () => process as never,
    })

    await manager.startSession({
      chatId: "chat-1",
      cwd: "/tmp/project",
      model: "gpt-5.4",
      sessionToken: null,
    })

    expect(process.messages).toHaveLength(3)
    expect((process.messages[0] as any).method).toBe("initialize")
    expect((process.messages[1] as any).method).toBe("initialized")
    expect((process.messages[2] as any).method).toBe("thread/start")
  })

  test("falls back to thread/start when thread/resume is recoverably missing", async () => {
    const process = new FakeCodexProcess((message, child) => {
      if (message.method === "initialize") {
        child.writeServerMessage({ id: message.id, result: { userAgent: "codex-test" } })
      } else if (message.method === "thread/resume") {
        child.writeServerMessage({
          id: message.id,
          error: { message: "thread/resume failed: thread not found" },
        })
      } else if (message.method === "thread/start") {
        child.writeServerMessage({
          id: message.id,
          result: { thread: { id: "thread-2" }, model: "gpt-5.4", reasoningEffort: "high" },
        })
      }
    })

    const manager = new CodexAppServerManager({
      spawnProcess: () => process as never,
    })

    await manager.startSession({
      chatId: "chat-1",
      cwd: "/tmp/project",
      model: "gpt-5.4",
      sessionToken: "missing-thread",
    })

    expect(process.messages.map((message: any) => message.method)).toEqual([
      "initialize",
      "initialized",
      "thread/resume",
      "thread/start",
    ])
  })

  test("forks a thread when a pending fork session token is provided", async () => {
    const process = new FakeCodexProcess((message, child) => {
      if (message.method === "initialize") {
        child.writeServerMessage({ id: message.id, result: { userAgent: "codex-test" } })
      } else if (message.method === "thread/fork") {
        child.writeServerMessage({
          id: message.id,
          result: { thread: { id: "thread-fork-1" }, model: "gpt-5.4", reasoningEffort: "high" },
        })
      }
    })

    const manager = new CodexAppServerManager({
      spawnProcess: () => process as never,
    })

    const sessionToken = await manager.startSession({
      chatId: "chat-1",
      cwd: "/tmp/project",
      model: "gpt-5.4",
      sessionToken: null,
      pendingForkSessionToken: "thread-source",
    })

    expect(sessionToken).toBe("thread-fork-1")
    expect(process.messages.map((message: any) => message.method)).toEqual([
      "initialize",
      "initialized",
      "thread/fork",
    ])
  })

  test("enables the update_plan tool on thread/start so Codex publishes its plan", async () => {
    const process = new FakeCodexProcess((message, child) => {
      if (message.method === "initialize") {
        child.writeServerMessage({ id: message.id, result: { userAgent: "codex-test" } })
      } else if (message.method === "thread/start") {
        child.writeServerMessage({ id: message.id, result: { thread: { id: "thread-1" } } })
      }
    })

    const manager = new CodexAppServerManager({ spawnProcess: () => process as never })

    await manager.startSession({
      chatId: "chat-1",
      cwd: "/tmp/project",
      model: "gpt-5.6-terra",
      sessionToken: null,
    })

    const threadStart = process.messages.find((message: any) => message.method === "thread/start") as any
    expect(threadStart.params.config).toEqual({ "tools.update_plan": { enabled: true } })
  })

  test("enables the update_plan tool when resuming a chat created before it was enabled", async () => {
    const process = new FakeCodexProcess((message, child) => {
      if (message.method === "initialize") {
        child.writeServerMessage({ id: message.id, result: { userAgent: "codex-test" } })
      } else if (message.method === "thread/resume") {
        child.writeServerMessage({ id: message.id, result: { thread: { id: "thread-old" } } })
      }
    })

    const manager = new CodexAppServerManager({ spawnProcess: () => process as never })

    await manager.startSession({
      chatId: "chat-1",
      cwd: "/tmp/project",
      model: "gpt-5.6-terra",
      sessionToken: "thread-old",
    })

    const threadResume = process.messages.find((message: any) => message.method === "thread/resume") as any
    expect(threadResume.params.config).toEqual({ "tools.update_plan": { enabled: true } })
  })

  test("a Codex session offers every enabled custom MCP server in its thread config", async () => {
    const stamps = { enabled: true, createdAt: "", updatedAt: "", lastTest: { status: "untested" } } as const
    const servers: McpServerConfig[] = [
      { ...stamps, id: "s1", name: "files", transport: "stdio", command: "/bin/files", args: ["--x"], env: { A: "1" }, cwd: "/srv" },
      { ...stamps, id: "h1", name: "design", transport: "http", url: "https://example.com/mcp", headers: { K: "v", Authorization: "Bearer TOKEN" } },
      { ...stamps, id: "e1", name: "events", transport: "sse", url: "https://example.com/sse", headers: {} },
    ]
    const grant: CustomMcpServerGrant = { servers, usableUntil: null }
    const expectedConfig = {
      "tools.update_plan": { enabled: true },
      "mcp_servers.files": { command: "/bin/files", args: ["--x"], env: { A: "1" }, cwd: "/srv" },
      "mcp_servers.design": { url: "https://example.com/mcp", http_headers: { K: "v", Authorization: "Bearer TOKEN" } },
    }
    for (const scope of ["main", "sub:run-1"] as const) {
      const process = new FakeCodexProcess((message, child) => {
        if (message.method === "initialize") {
          child.writeServerMessage({ id: message.id, result: { userAgent: "codex-test" } })
        } else if (message.method === "thread/start" || message.method === "thread/resume") {
          child.writeServerMessage({ id: message.id, result: { thread: { id: "thread-1" } } })
        }
      })
      const manager = new CodexAppServerManager({
        spawnProcess: () => process as never,
        resolveCustomMcpServers: async () => grant,
      })

      await manager.startSession({ chatId: "chat-1", scope, cwd: "/tmp/project", model: "gpt-5.4", sessionToken: null })
      await manager.startSession({ chatId: "chat-2", scope, cwd: "/tmp/project", model: "gpt-5.4", sessionToken: "thread-old" })

      const threadStart = process.messages.find((message: any) => message.method === "thread/start") as any
      const threadResume = process.messages.find((message: any) => message.method === "thread/resume") as any
      expect(threadStart.params.config).toEqual(expectedConfig)
      expect(threadResume.params.config).toEqual(expectedConfig)
    }
  })

  test("a session whose MCP bearer has expired respawns on the next start", async () => {
    let clock = 1_000
    let spawned = 0
    const manager = new CodexAppServerManager({
      spawnProcess: () => {
        spawned += 1
        return new FakeCodexProcess((message, child) => {
          if (message.method === "initialize") {
            child.writeServerMessage({ id: message.id, result: { userAgent: "codex-test" } })
          } else if (message.method === "thread/start") {
            child.writeServerMessage({ id: message.id, result: { thread: { id: "thread-1" } } })
          }
        }) as never
      },
      resolveCustomMcpServers: async () => ({ servers: [], usableUntil: 2_000 }),
      now: () => clock,
    })
    const start = () => manager.startSession({ chatId: "chat-1", cwd: "/tmp/project", model: "gpt-5.4", sessionToken: null })

    await start()
    await start()
    expect(spawned).toBe(1)

    clock = 2_000
    await start()
    expect(spawned).toBe(2)
  })

  test("maps fast mode and reasoning into app-server params", async () => {
    const process = new FakeCodexProcess((message, child) => {
      if (message.method === "initialize") {
        child.writeServerMessage({ id: message.id, result: { userAgent: "codex-test" } })
      } else if (message.method === "thread/start") {
        child.writeServerMessage({
          id: message.id,
          result: { thread: { id: "thread-1" }, model: "gpt-5.4", reasoningEffort: "high" },
        })
      } else if (message.method === "turn/start") {
        child.writeServerMessage({
          id: message.id,
          result: { turn: { id: "turn-1", status: "completed", error: null } },
        })
        child.writeServerMessage({
          method: "turn/completed",
          params: {
            threadId: "thread-1",
            turn: { id: "turn-1", status: "completed", error: null },
          },
        })
      }
    })

    const manager = new CodexAppServerManager({
      spawnProcess: () => process as never,
    })

    await manager.startSession({
      chatId: "chat-1",
      cwd: "/tmp/project",
      model: "gpt-5.4",
      serviceTier: "fast",
      sessionToken: null,
    })

    const turn = await manager.startTurn({
      chatId: "chat-1",
      model: "gpt-5.4",
      effort: "xhigh",
      serviceTier: "fast",
      content: "Run pwd",
      planMode: false,
      onToolRequest: async () => ({}),
    })

    await collectStream(turn.stream)

    const threadStart = process.messages.find((message: any) => message.method === "thread/start") as
      | { method: "thread/start"; params: { serviceTier?: string } }
      | undefined
    const turnStart = process.messages.find((message: any) => message.method === "turn/start") as
      | { method: "turn/start"; params: { effort?: string; serviceTier?: string } }
      | undefined

    expect(threadStart?.params.serviceTier).toBe("fast")
    expect(turnStart?.params.effort).toBe("xhigh")
    expect(turnStart?.params.serviceTier).toBe("fast")
  })

  test("maps thread token usage updates into context window transcript entries", async () => {
    const process = new FakeCodexProcess((message, child) => {
      if (message.method === "initialize") {
        child.writeServerMessage({ id: message.id, result: { userAgent: "codex-test" } })
      } else if (message.method === "thread/start") {
        child.writeServerMessage({
          id: message.id,
          result: { thread: { id: "thread-usage" }, model: "gpt-5.4", reasoningEffort: "high" },
        })
      } else if (message.method === "turn/start") {
        child.writeServerMessage({
          id: message.id,
          result: { turn: { id: "turn-usage", status: "completed", error: null } },
        })
        child.writeServerMessage({
          method: "thread/tokenUsage/updated",
          params: {
            threadId: "thread-usage",
            turnId: "turn-usage",
            tokenUsage: {
              total: {
                inputTokens: 11_833,
                cachedInputTokens: 3456,
                outputTokens: 6,
                reasoningOutputTokens: 0,
                totalTokens: 11_839,
              },
              last: {
                inputTokens: 120,
                cachedInputTokens: 0,
                outputTokens: 6,
                reasoningOutputTokens: 0,
                totalTokens: 126,
              },
              modelContextWindow: 258_400,
            },
          },
        })
        child.writeServerMessage({
          method: "turn/completed",
          params: {
            threadId: "thread-usage",
            turn: { id: "turn-usage", status: "completed", error: null },
          },
        })
      }
    })

    const manager = new CodexAppServerManager({
      spawnProcess: () => process as never,
    })

    await manager.startSession({
      chatId: "chat-1",
      cwd: "/tmp/project",
      model: "gpt-5.4",
      sessionToken: null,
    })

    const turn = await manager.startTurn({
      chatId: "chat-1",
      model: "gpt-5.4",
      content: "Hello",
      planMode: false,
      onToolRequest: async () => ({}),
    })

    const events = await collectStream(turn.stream)
    const usageEvent = events.find((event) => event.type === "transcript" && event.entry.kind === "context_window_updated")

    expect(usageEvent).toBeDefined()
    if (!usageEvent || usageEvent.type !== "transcript" || usageEvent.entry.kind !== "context_window_updated") {
      throw new Error("missing usage event")
    }

    expect(usageEvent.entry.usage).toMatchObject({
      usedTokens: 126,
      totalProcessedTokens: 11_839,
      maxTokens: 258_400,
      inputTokens: 120,
      cachedInputTokens: 0,
      outputTokens: 6,
      reasoningOutputTokens: 0,
      lastUsedTokens: 126,
      compactsAutomatically: true,
    })
  })

  test("result entry carries usage tokens from the last token usage snapshot", async () => {
    const process = new FakeCodexProcess((message, child) => {
      if (message.method === "initialize") {
        child.writeServerMessage({ id: message.id, result: { userAgent: "codex-test" } })
      } else if (message.method === "thread/start") {
        child.writeServerMessage({
          id: message.id,
          result: { thread: { id: "thread-result-usage" }, model: "gpt-5.4", reasoningEffort: "high" },
        })
      } else if (message.method === "turn/start") {
        child.writeServerMessage({
          id: message.id,
          result: { turn: { id: "turn-result-usage", status: "completed", error: null } },
        })
        child.writeServerMessage({
          method: "thread/tokenUsage/updated",
          params: {
            threadId: "thread-result-usage",
            turnId: "turn-result-usage",
            tokenUsage: {
              total: {
                inputTokens: 500,
                cachedInputTokens: 100,
                outputTokens: 42,
                reasoningOutputTokens: 0,
                totalTokens: 542,
              },
              last: {
                inputTokens: 500,
                cachedInputTokens: 100,
                outputTokens: 42,
                reasoningOutputTokens: 0,
                totalTokens: 542,
              },
              modelContextWindow: 128_000,
            },
          },
        })
        child.writeServerMessage({
          method: "turn/completed",
          params: {
            threadId: "thread-result-usage",
            turn: { id: "turn-result-usage", status: "completed", error: null },
          },
        })
      }
    })

    const manager = new CodexAppServerManager({
      spawnProcess: () => process as never,
    })

    await manager.startSession({
      chatId: "chat-result-usage",
      cwd: "/tmp/project",
      model: "gpt-5.4",
      sessionToken: null,
    })

    const turn = await manager.startTurn({
      chatId: "chat-result-usage",
      model: "gpt-5.4",
      content: "Hello",
      planMode: false,
      onToolRequest: async () => ({}),
    })

    const events = await collectStream(turn.stream)
    const resultEvent = events.find((event: any) => event.type === "transcript" && event.entry.kind === "result")

    expect(resultEvent).toBeDefined()
    if (!resultEvent || resultEvent.type !== "transcript" || resultEvent.entry.kind !== "result") {
      throw new Error("missing result event")
    }

    expect(resultEvent.entry.usage).toBeDefined()
    expect(resultEvent.entry.usage).toMatchObject({
      inputTokens: 500,
      cachedInputTokens: 100,
      outputTokens: 42,
    })
  })

  test("generateStructured returns the final assistant JSON and stops the transient session", async () => {
    const process = new FakeCodexProcess((message, child) => {
      if (message.method === "initialize") {
        child.writeServerMessage({ id: message.id, result: { userAgent: "codex-test" } })
      } else if (message.method === "thread/start") {
        child.writeServerMessage({
          id: message.id,
          result: { thread: { id: "thread-structured" }, model: "gpt-5.5", reasoningEffort: "high" },
        })
      } else if (message.method === "turn/start") {
        child.writeServerMessage({
          id: message.id,
          result: { turn: { id: "turn-structured", status: "completed", error: null } },
        })
        child.writeServerMessage({
          method: "item/completed",
          params: {
            threadId: "thread-structured",
            turnId: "turn-structured",
            item: {
              type: "agentMessage",
              id: "msg-structured",
              text: "{\"title\":\"Codex title\"}",
              phase: "final_answer",
            },
          },
        })
        child.writeServerMessage({
          method: "turn/completed",
          params: {
            threadId: "thread-structured",
            turn: { id: "turn-structured", status: "completed", error: null },
          },
        })
      }
    })

    const manager = new CodexAppServerManager({
      spawnProcess: () => process as never,
    })

    const result = await manager.generateStructured({
      cwd: "/tmp/project",
      prompt: "Return JSON",
    })

    expect(result).toBe("{\"title\":\"Codex title\"}")
    expect(process.killed).toBe(true)
    expect((process.messages.find((message: any) => message.method === "thread/start") as any)?.params.model).toBe("gpt-5.5")
    expect((process.messages.find((message: any) => message.method === "turn/start") as any)?.params.model).toBe("gpt-5.5")
    expect(Object.keys((process.messages.find((message: any) => message.method === "turn/start") as any).params)).not.toContain("outputSchema")
  })

  test("generateStructured sends its outputSchema on turn/start", async () => {
    const process = new FakeCodexProcess((message, child) => {
      if (message.method === "initialize") {
        child.writeServerMessage({ id: message.id, result: { userAgent: "codex-test" } })
      } else if (message.method === "thread/start") {
        child.writeServerMessage({
          id: message.id,
          result: { thread: { id: "thread-schema" }, model: "gpt-6-luna", reasoningEffort: "low" },
        })
      } else if (message.method === "turn/start") {
        child.writeServerMessage({
          id: message.id,
          result: { turn: { id: "turn-schema", status: "completed", error: null } },
        })
        child.writeServerMessage({
          method: "item/completed",
          params: {
            threadId: "thread-schema",
            turnId: "turn-schema",
            item: {
              type: "agentMessage",
              id: "msg-schema",
              text: "{\"title\":\"Codex title\"}",
              phase: "final_answer",
            },
          },
        })
        child.writeServerMessage({
          method: "turn/completed",
          params: {
            threadId: "thread-schema",
            turn: { id: "turn-schema", status: "completed", error: null },
          },
        })
      }
    })

    const manager = new CodexAppServerManager({
      spawnProcess: () => process as never,
    })
    const outputSchema = {
      type: "object",
      properties: { title: { type: "string" } },
      required: ["title"],
      additionalProperties: false,
    }

    const result = await manager.generateStructured({
      cwd: "/tmp/project",
      prompt: "Generate a title",
      model: "gpt-6-luna",
      outputSchema,
    })

    expect(result).toBe("{\"title\":\"Codex title\"}")
    const turnStart = process.messages.find((message: any) => message.method === "turn/start") as any
    expect(turnStart?.params.outputSchema).toEqual(outputSchema)
    expect(turnStart?.params.model).toBe("gpt-6-luna")
    expect(turnStart?.params.input[0]?.text).toBe("Generate a title")
  })

  test("maps command execution and agent output into the shared transcript stream", async () => {
    const process = new FakeCodexProcess((message, child) => {
      if (message.method === "initialize") {
        child.writeServerMessage({ id: message.id, result: { userAgent: "codex-test" } })
      } else if (message.method === "thread/start") {
        child.writeServerMessage({
          id: message.id,
          result: { thread: { id: "thread-1" }, model: "gpt-5.4", reasoningEffort: "high" },
        })
      } else if (message.method === "turn/start") {
        child.writeServerMessage({
          id: message.id,
          result: { turn: { id: "turn-1", status: "inProgress", error: null } },
        })
        child.writeServerMessage({
          method: "item/started",
          params: {
            threadId: "thread-1",
            turnId: "turn-1",
            item: {
              type: "commandExecution",
              id: "call-1",
              command: "/bin/zsh -lc pwd",
              status: "inProgress",
            },
          },
        })
        child.writeServerMessage({
          method: "item/completed",
          params: {
            threadId: "thread-1",
            turnId: "turn-1",
            item: {
              type: "commandExecution",
              id: "call-1",
              command: "/bin/zsh -lc pwd",
              status: "completed",
              aggregatedOutput: "/tmp/project\n",
              exitCode: 0,
            },
          },
        })
        child.writeServerMessage({
          method: "item/completed",
          params: {
            threadId: "thread-1",
            turnId: "turn-1",
            item: {
              type: "agentMessage",
              id: "msg-1",
              text: "/tmp/project",
              phase: "final_answer",
            },
          },
        })
        child.writeServerMessage({
          method: "turn/completed",
          params: {
            threadId: "thread-1",
            turn: { id: "turn-1", status: "completed", error: null },
          },
        })
      }
    })

    const manager = new CodexAppServerManager({
      spawnProcess: () => process as never,
    })

    await manager.startSession({
      chatId: "chat-1",
      cwd: "/tmp/project",
      model: "gpt-5.4",
      sessionToken: null,
    })

    const turn = await manager.startTurn({
      chatId: "chat-1",
      model: "gpt-5.4",
      content: "Run pwd",
      planMode: false,
      onToolRequest: async () => ({}),
    })

    const events = await collectStream(turn.stream)
    const transcriptKinds = events
      .filter((event) => event.type === "transcript")
      .map((event) => event.entry.kind)

    expect(events[0]).toEqual({ type: "session_token", sessionToken: "thread-1" })
    expect(transcriptKinds).toEqual(["system_init", "tool_call", "tool_result", "assistant_text", "result"])
  })

  test("emits only a compact boundary when Codex reports thread compaction", async () => {
    const process = new FakeCodexProcess((message, child) => {
      if (message.method === "initialize") {
        child.writeServerMessage({ id: message.id, result: { userAgent: "codex-test" } })
      } else if (message.method === "thread/start") {
        child.writeServerMessage({
          id: message.id,
          result: { thread: { id: "thread-1" }, model: "gpt-5.4", reasoningEffort: "high" },
        })
      } else if (message.method === "turn/start") {
        child.writeServerMessage({
          id: message.id,
          result: { turn: { id: "turn-1", status: "inProgress", error: null } },
        })
        child.writeServerMessage({
          method: "thread/compacted",
          params: {
            threadId: "thread-1",
            turnId: "turn-1",
          },
        })
        child.writeServerMessage({
          method: "turn/completed",
          params: {
            threadId: "thread-1",
            turn: { id: "turn-1", status: "completed", error: null },
          },
        })
      }
    })

    const manager = new CodexAppServerManager({
      spawnProcess: () => process as never,
    })

    await manager.startSession({
      chatId: "chat-1",
      cwd: "/tmp/project",
      model: "gpt-5.4",
      sessionToken: null,
    })

    const turn = await manager.startTurn({
      chatId: "chat-1",
      model: "gpt-5.4",
      content: "/compact",
      planMode: false,
      onToolRequest: async () => ({}),
    })

    const events = await collectStream(turn.stream)
    const transcriptKinds = events
      .filter((event) => event.type === "transcript")
      .map((event) => event.entry.kind)

    expect(transcriptKinds).toEqual(["system_init", "compact_boundary", "result"])
    expect(transcriptKinds).not.toContain("context_cleared")
  })

  test("maps fileChange updates into edit_file tool calls", async () => {
    const process = new FakeCodexProcess((message, child) => {
      if (message.method === "initialize") {
        child.writeServerMessage({ id: message.id, result: { userAgent: "codex-test" } })
      } else if (message.method === "thread/start") {
        child.writeServerMessage({
          id: message.id,
          result: { thread: { id: "thread-1" }, model: "gpt-5.4", reasoningEffort: "high" },
        })
      } else if (message.method === "turn/start") {
        child.writeServerMessage({
          id: message.id,
          result: { turn: { id: "turn-1", status: "inProgress", error: null } },
        })
        child.writeServerMessage({
          method: "item/started",
          params: {
            threadId: "thread-1",
            turnId: "turn-1",
            item: {
              type: "fileChange",
              id: "call-1",
              changes: [
                {
                  path: "/tmp/project/test.md",
                  kind: {
                    type: "update",
                    move_path: null,
                  },
                  diff: "@@ -1,2 +1,2 @@\n-old line\n+new line",
                },
              ],
              status: "inProgress",
            },
          },
        })
        child.writeServerMessage({
          method: "item/completed",
          params: {
            threadId: "thread-1",
            turnId: "turn-1",
            item: {
              type: "fileChange",
              id: "call-1",
              changes: [
                {
                  path: "/tmp/project/test.md",
                  kind: {
                    type: "update",
                    move_path: null,
                  },
                  diff: "@@ -1,2 +1,2 @@\n-old line\n+new line",
                },
              ],
              status: "completed",
            },
          },
        })
        child.writeServerMessage({
          method: "turn/completed",
          params: {
            threadId: "thread-1",
            turn: { id: "turn-1", status: "completed", error: null },
          },
        })
      }
    })

    const manager = new CodexAppServerManager({
      spawnProcess: () => process as never,
    })

    await manager.startSession({
      chatId: "chat-1",
      cwd: "/tmp/project",
      model: "gpt-5.4",
      sessionToken: null,
    })

    const turn = await manager.startTurn({
      chatId: "chat-1",
      model: "gpt-5.4",
      content: "edit a file",
      planMode: false,
      onToolRequest: async () => ({}),
    })

    const events = await collectStream(turn.stream)
    const toolCall = events.find((event) => event.type === "transcript" && event.entry.kind === "tool_call")

    expect(toolCall?.entry.kind).toBe("tool_call")
    if (!toolCall || toolCall.entry.kind !== "tool_call") throw new Error("missing tool call")
    expect(toolCall.entry.tool.toolKind).toBe("edit_file")
    expect(toolCall.entry.tool.toolName).toBe("Edit")
    expect(toolCall.entry.tool.input).toEqual({
      filePath: "/tmp/project/test.md",
      oldString: "old line",
      newString: "new line",
    })
  })

  test("maps fileChange adds into write_file tool calls", async () => {
    const process = new FakeCodexProcess((message, child) => {
      if (message.method === "initialize") {
        child.writeServerMessage({ id: message.id, result: { userAgent: "codex-test" } })
      } else if (message.method === "thread/start") {
        child.writeServerMessage({
          id: message.id,
          result: { thread: { id: "thread-1" }, model: "gpt-5.4", reasoningEffort: "high" },
        })
      } else if (message.method === "turn/start") {
        child.writeServerMessage({
          id: message.id,
          result: { turn: { id: "turn-1", status: "inProgress", error: null } },
        })
        child.writeServerMessage({
          method: "item/started",
          params: {
            threadId: "thread-1",
            turnId: "turn-1",
            item: {
              type: "fileChange",
              id: "call-1",
              changes: [
                {
                  path: "/tmp/project/test.md",
                  kind: {
                    type: "add",
                    move_path: null,
                  },
                  diff: "@@ -0,0 +1,2 @@\n+hello\n+world",
                },
              ],
              status: "inProgress",
            },
          },
        })
        child.writeServerMessage({
          method: "item/completed",
          params: {
            threadId: "thread-1",
            turnId: "turn-1",
            item: {
              type: "fileChange",
              id: "call-1",
              changes: [
                {
                  path: "/tmp/project/test.md",
                  kind: {
                    type: "add",
                    move_path: null,
                  },
                  diff: "@@ -0,0 +1,2 @@\n+hello\n+world",
                },
              ],
              status: "completed",
            },
          },
        })
        child.writeServerMessage({
          method: "turn/completed",
          params: {
            threadId: "thread-1",
            turn: { id: "turn-1", status: "completed", error: null },
          },
        })
      }
    })

    const manager = new CodexAppServerManager({
      spawnProcess: () => process as never,
    })

    await manager.startSession({
      chatId: "chat-1",
      cwd: "/tmp/project",
      model: "gpt-5.4",
      sessionToken: null,
    })

    const turn = await manager.startTurn({
      chatId: "chat-1",
      model: "gpt-5.4",
      content: "write a file",
      planMode: false,
      onToolRequest: async () => ({}),
    })

    const events = await collectStream(turn.stream)
    const toolCall = events.find((event) => event.type === "transcript" && event.entry.kind === "tool_call")

    expect(toolCall?.entry.kind).toBe("tool_call")
    if (!toolCall || toolCall.entry.kind !== "tool_call") throw new Error("missing tool call")
    expect(toolCall.entry.tool.toolKind).toBe("write_file")
    expect(toolCall.entry.tool.toolName).toBe("Write")
    expect(toolCall.entry.tool.input).toEqual({
      filePath: "/tmp/project/test.md",
      content: "hello\nworld",
    })
  })

  test("maps plain-text fileChange adds into write_file tool calls", async () => {
    const process = new FakeCodexProcess((message, child) => {
      if (message.method === "initialize") {
        child.writeServerMessage({ id: message.id, result: { userAgent: "codex-test" } })
      } else if (message.method === "thread/start") {
        child.writeServerMessage({
          id: message.id,
          result: { thread: { id: "thread-1" }, model: "gpt-5.4", reasoningEffort: "high" },
        })
      } else if (message.method === "turn/start") {
        child.writeServerMessage({
          id: message.id,
          result: { turn: { id: "turn-1", status: "inProgress", error: null } },
        })
        child.writeServerMessage({
          method: "item/completed",
          params: {
            threadId: "thread-1",
            turnId: "turn-1",
            item: {
              type: "fileChange",
              id: "call-1",
              changes: [
                {
                  path: "/tmp/project/test.md",
                  kind: {
                    type: "add",
                    move_path: null,
                  },
                  diff: "hello\nworld\n",
                },
              ],
              status: "completed",
            },
          },
        })
        child.writeServerMessage({
          method: "turn/completed",
          params: {
            threadId: "thread-1",
            turn: { id: "turn-1", status: "completed", error: null },
          },
        })
      }
    })

    const manager = new CodexAppServerManager({
      spawnProcess: () => process as never,
    })

    await manager.startSession({
      chatId: "chat-1",
      cwd: "/tmp/project",
      model: "gpt-5.4",
      sessionToken: null,
    })

    const turn = await manager.startTurn({
      chatId: "chat-1",
      model: "gpt-5.4",
      content: "write a file",
      planMode: false,
      onToolRequest: async () => ({}),
    })

    const events = await collectStream(turn.stream)
    const toolCall = events.find((event) => event.type === "transcript" && event.entry.kind === "tool_call")

    expect(toolCall?.entry.kind).toBe("tool_call")
    if (!toolCall || toolCall.entry.kind !== "tool_call") throw new Error("missing tool call")
    expect(toolCall.entry.tool.toolKind).toBe("write_file")
    expect(toolCall.entry.tool.input).toEqual({
      filePath: "/tmp/project/test.md",
      content: "hello\nworld\n",
    })
  })

  test("maps plain-text fileChange deletes into delete_file tool calls", async () => {
    const process = new FakeCodexProcess((message, child) => {
      if (message.method === "initialize") {
        child.writeServerMessage({ id: message.id, result: { userAgent: "codex-test" } })
      } else if (message.method === "thread/start") {
        child.writeServerMessage({
          id: message.id,
          result: { thread: { id: "thread-1" }, model: "gpt-5.4", reasoningEffort: "high" },
        })
      } else if (message.method === "turn/start") {
        child.writeServerMessage({
          id: message.id,
          result: { turn: { id: "turn-1", status: "inProgress", error: null } },
        })
        child.writeServerMessage({
          method: "item/completed",
          params: {
            threadId: "thread-1",
            turnId: "turn-1",
            item: {
              type: "fileChange",
              id: "call-1",
              changes: [
                {
                  path: "/tmp/project/test.md",
                  kind: {
                    type: "delete",
                    move_path: null,
                  },
                  diff: "hello\nworld\n",
                },
              ],
              status: "completed",
            },
          },
        })
        child.writeServerMessage({
          method: "turn/completed",
          params: {
            threadId: "thread-1",
            turn: { id: "turn-1", status: "completed", error: null },
          },
        })
      }
    })

    const manager = new CodexAppServerManager({
      spawnProcess: () => process as never,
    })

    await manager.startSession({
      chatId: "chat-1",
      cwd: "/tmp/project",
      model: "gpt-5.4",
      sessionToken: null,
    })

    const turn = await manager.startTurn({
      chatId: "chat-1",
      model: "gpt-5.4",
      content: "delete a file",
      planMode: false,
      onToolRequest: async () => ({}),
    })

    const events = await collectStream(turn.stream)
    const toolCall = events.find((event) => event.type === "transcript" && event.entry.kind === "tool_call")

    expect(toolCall?.entry.kind).toBe("tool_call")
    if (!toolCall || toolCall.entry.kind !== "tool_call") throw new Error("missing tool call")
    expect(toolCall.entry.tool.toolKind).toBe("delete_file")
    expect(toolCall.entry.tool.toolName).toBe("Delete")
    expect(toolCall.entry.tool.input).toEqual({
      filePath: "/tmp/project/test.md",
      content: "hello\nworld\n",
    })
  })

  test("splits multi-change fileChange items into multiple tool calls and results", async () => {
    const process = new FakeCodexProcess((message, child) => {
      if (message.method === "initialize") {
        child.writeServerMessage({ id: message.id, result: { userAgent: "codex-test" } })
      } else if (message.method === "thread/start") {
        child.writeServerMessage({
          id: message.id,
          result: { thread: { id: "thread-1" }, model: "gpt-5.4", reasoningEffort: "high" },
        })
      } else if (message.method === "turn/start") {
        child.writeServerMessage({
          id: message.id,
          result: { turn: { id: "turn-1", status: "inProgress", error: null } },
        })
        child.writeServerMessage({
          method: "item/completed",
          params: {
            threadId: "thread-1",
            turnId: "turn-1",
            item: {
              type: "fileChange",
              id: "call-1",
              changes: [
                {
                  path: "/tmp/project/one.md",
                  kind: {
                    type: "add",
                    move_path: null,
                  },
                  diff: "@@ -0,0 +1,2 @@\n+hello\n+world",
                },
                {
                  path: "/tmp/project/two.md",
                  kind: {
                    type: "update",
                    move_path: null,
                  },
                  diff: "@@ -1,2 +1,2 @@\n-old line\n+new line",
                },
              ],
              status: "completed",
            },
          },
        })
        child.writeServerMessage({
          method: "turn/completed",
          params: {
            threadId: "thread-1",
            turn: { id: "turn-1", status: "completed", error: null },
          },
        })
      }
    })

    const manager = new CodexAppServerManager({
      spawnProcess: () => process as never,
    })

    await manager.startSession({
      chatId: "chat-1",
      cwd: "/tmp/project",
      model: "gpt-5.4",
      sessionToken: null,
    })

    const turn = await manager.startTurn({
      chatId: "chat-1",
      model: "gpt-5.4",
      content: "change multiple files",
      planMode: false,
      onToolRequest: async () => ({}),
    })

    const events = await collectStream(turn.stream)
    const toolCalls = events.filter((event) => event.type === "transcript" && event.entry.kind === "tool_call")
    const toolResults = events.filter((event) => event.type === "transcript" && event.entry.kind === "tool_result")

    expect(toolCalls).toHaveLength(2)
    expect(toolResults).toHaveLength(2)

    expect(toolCalls[0]?.entry.kind).toBe("tool_call")
    expect(toolCalls[1]?.entry.kind).toBe("tool_call")
    if (toolCalls[0]?.entry.kind !== "tool_call" || toolCalls[1]?.entry.kind !== "tool_call") {
      throw new Error("missing tool calls")
    }

    expect(toolCalls[0].entry.tool.toolKind).toBe("write_file")
    expect(toolCalls[0].entry.tool.toolId).toBe("call-1:change:0")
    expect(toolCalls[0].entry.tool.input).toEqual({
      filePath: "/tmp/project/one.md",
      content: "hello\nworld",
    })

    expect(toolCalls[1].entry.tool.toolKind).toBe("edit_file")
    expect(toolCalls[1].entry.tool.toolId).toBe("call-1:change:1")
    expect(toolCalls[1].entry.tool.input).toEqual({
      filePath: "/tmp/project/two.md",
      oldString: "old line",
      newString: "new line",
    })

    expect(toolResults[0]?.entry.kind).toBe("tool_result")
    expect(toolResults[1]?.entry.kind).toBe("tool_result")
    if (toolResults[0]?.entry.kind !== "tool_result" || toolResults[1]?.entry.kind !== "tool_result") {
      throw new Error("missing tool results")
    }

    expect(toolResults[0].entry.toolId).toBe("call-1:change:0")
    expect(toolResults[1].entry.toolId).toBe("call-1:change:1")
  })

  test("maps plan updates into TodoWrite and synthesizes ExitPlanMode on successful plan turns", async () => {
    const process = new FakeCodexProcess((message, child) => {
      if (message.method === "initialize") {
        child.writeServerMessage({ id: message.id, result: { userAgent: "codex-test" } })
      } else if (message.method === "thread/start") {
        child.writeServerMessage({
          id: message.id,
          result: { thread: { id: "thread-1" }, model: "gpt-5.4", reasoningEffort: "high" },
        })
      } else if (message.method === "turn/start") {
        child.writeServerMessage({
          id: message.id,
          result: { turn: { id: "turn-1", status: "inProgress", error: null } },
        })
        child.writeServerMessage({
          method: "turn/plan/updated",
          params: {
            threadId: "thread-1",
            turnId: "turn-1",
            explanation: "Plan the work",
            plan: [
              { step: "Inspect repo", status: "completed" },
              { step: "Implement changes", status: "inProgress" },
            ],
          },
        })
        child.writeServerMessage({
          method: "item/started",
          params: {
            threadId: "thread-1",
            turnId: "turn-1",
            item: {
              type: "plan",
              id: "plan-1",
              text: "",
            },
          },
        })
        child.writeServerMessage({
          method: "item/plan/delta",
          params: {
            threadId: "thread-1",
            turnId: "turn-1",
            itemId: "plan-1",
            delta: "## Plan\n\n- [x] Inspect repo\n- [ ] Implement changes",
          },
        })
        child.writeServerMessage({
          method: "turn/completed",
          params: {
            threadId: "thread-1",
            turn: { id: "turn-1", status: "completed", error: null },
          },
        })
      }
    })

    const manager = new CodexAppServerManager({
      spawnProcess: () => process as never,
    })

    await manager.startSession({
      chatId: "chat-1",
      cwd: "/tmp/project",
      model: "gpt-5.4",
      sessionToken: null,
    })

    const turn = await manager.startTurn({
      chatId: "chat-1",
      model: "gpt-5.4",
      content: "make a plan",
      planMode: true,
      onToolRequest: async () => ({ confirmed: true }),
    })

    const events = await collectStream(turn.stream)
    const toolCalls = events
      .filter((event) => event.type === "transcript" && event.entry.kind === "tool_call")
      .map((event) => event.entry.tool)

    expect(toolCalls[0]?.toolKind).toBe("todo_write")
    expect(toolCalls[1]?.toolKind).toBe("exit_plan_mode")
    if (!toolCalls[1] || toolCalls[1].toolKind !== "exit_plan_mode") {
      throw new Error("missing ExitPlanMode tool")
    }
    expect(toolCalls[1].input.summary).toBe("Plan the work")
    expect(toolCalls[1].input.plan).toContain("## Plan")
  })

  test("maps collab agent tool calls into subagent_task", async () => {
    const process = new FakeCodexProcess((message, child) => {
      if (message.method === "initialize") {
        child.writeServerMessage({ id: message.id, result: { userAgent: "codex-test" } })
      } else if (message.method === "thread/start") {
        child.writeServerMessage({
          id: message.id,
          result: { thread: { id: "thread-1" }, model: "gpt-5.4", reasoningEffort: "high" },
        })
      } else if (message.method === "turn/start") {
        child.writeServerMessage({
          id: message.id,
          result: { turn: { id: "turn-1", status: "inProgress", error: null } },
        })
        child.writeServerMessage({
          method: "item/completed",
          params: {
            threadId: "thread-1",
            turnId: "turn-1",
            item: {
              type: "collabAgentToolCall",
              id: "agent-1",
              tool: "spawnAgent",
              status: "completed",
              senderThreadId: "thread-1",
              receiverThreadIds: ["thread-2"],
              prompt: "Inspect tests",
              agentsStates: {
                "thread-2": { status: "running", message: "Inspecting" },
              },
            },
          },
        })
        child.writeServerMessage({
          method: "turn/completed",
          params: {
            threadId: "thread-1",
            turn: { id: "turn-1", status: "completed", error: null },
          },
        })
      }
    })

    const manager = new CodexAppServerManager({
      spawnProcess: () => process as never,
    })

    await manager.startSession({
      chatId: "chat-1",
      cwd: "/tmp/project",
      model: "gpt-5.4",
      sessionToken: null,
    })

    const turn = await manager.startTurn({
      chatId: "chat-1",
      model: "gpt-5.4",
      content: "spawn an agent",
      planMode: false,
      onToolRequest: async () => ({}),
    })

    const events = await collectStream(turn.stream)
    const toolCall = events.find((event) => event.type === "transcript" && event.entry.kind === "tool_call")

    expect(toolCall?.entry.kind).toBe("tool_call")
    if (!toolCall || toolCall.entry.kind !== "tool_call") throw new Error("missing tool call")
    expect(toolCall.entry.tool.toolKind).toBe("subagent_task")
    expect(toolCall.entry.tool.input).toEqual({ subagentType: "spawnAgent" })
  })

  test("uses the completed webSearch query when the started item is empty", async () => {
    const process = new FakeCodexProcess((message, child) => {
      if (message.method === "initialize") {
        child.writeServerMessage({ id: message.id, result: { userAgent: "codex-test" } })
      } else if (message.method === "thread/start") {
        child.writeServerMessage({
          id: message.id,
          result: { thread: { id: "thread-1" }, model: "gpt-5.4", reasoningEffort: "high" },
        })
      } else if (message.method === "turn/start") {
        child.writeServerMessage({
          id: message.id,
          result: { turn: { id: "turn-1", status: "inProgress", error: null } },
        })
        child.writeServerMessage({
          method: "item/started",
          params: {
            threadId: "thread-1",
            turnId: "turn-1",
            item: {
              type: "webSearch",
              id: "ws-1",
              query: "",
            },
          },
        })
        child.writeServerMessage({
          method: "item/completed",
          params: {
            threadId: "thread-1",
            turnId: "turn-1",
            item: {
              type: "webSearch",
              id: "ws-1",
              query: "jake mor",
              action: {
                type: "search",
                query: "jake mor",
                queries: ["jake mor"],
              },
            },
          },
        })
        child.writeServerMessage({
          method: "turn/completed",
          params: {
            threadId: "thread-1",
            turn: { id: "turn-1", status: "completed", error: null },
          },
        })
      }
    })

    const manager = new CodexAppServerManager({
      spawnProcess: () => process as never,
    })

    await manager.startSession({
      chatId: "chat-1",
      cwd: "/tmp/project",
      model: "gpt-5.4",
      sessionToken: null,
    })

    const turn = await manager.startTurn({
      chatId: "chat-1",
      model: "gpt-5.4",
      content: "search",
      planMode: false,
      onToolRequest: async () => ({}),
    })

    const events = await collectStream(turn.stream)
    const toolCalls = events.filter((event) => event.type === "transcript" && event.entry.kind === "tool_call")

    expect(toolCalls).toHaveLength(1)
    const toolCall = toolCalls[0]
    if (toolCall.entry.kind !== "tool_call") throw new Error("missing tool call")
    expect(toolCall.entry.tool.toolKind).toBe("web_search")
    expect(toolCall.entry.tool.input).toEqual({ query: "jake mor" })
  })

  test("responds to unsupported dynamic tool requests with a generic tool error", async () => {
    const process = new FakeCodexProcess((message, child) => {
      if (message.method === "initialize") {
        child.writeServerMessage({ id: message.id, result: { userAgent: "codex-test" } })
      } else if (message.method === "thread/start") {
        child.writeServerMessage({
          id: message.id,
          result: { thread: { id: "thread-1" }, model: "gpt-5.4", reasoningEffort: "high" },
        })
      } else if (message.method === "turn/start") {
        child.writeServerMessage({
          id: message.id,
          result: { turn: { id: "turn-1", status: "inProgress", error: null } },
        })
        child.writeServerMessage({
          id: "dyn-1",
          method: "item/tool/call",
          params: {
            threadId: "thread-1",
            turnId: "turn-1",
            callId: "call-1",
            tool: "custom_tool",
            arguments: { value: 1 },
          },
        })
        child.writeServerMessage({
          method: "turn/completed",
          params: {
            threadId: "thread-1",
            turn: { id: "turn-1", status: "completed", error: null },
          },
        })
      }
    })

    const manager = new CodexAppServerManager({
      spawnProcess: () => process as never,
    })

    await manager.startSession({
      chatId: "chat-1",
      cwd: "/tmp/project",
      model: "gpt-5.4",
      sessionToken: null,
    })

    const turn = await manager.startTurn({
      chatId: "chat-1",
      model: "gpt-5.4",
      content: "call tool",
      planMode: false,
      onToolRequest: async () => ({}),
    })

    const events = await collectStream(turn.stream)
    const toolCall = events.find((event) => event.type === "transcript" && event.entry.kind === "tool_call")
    const toolResult = events.find((event) => event.type === "transcript" && event.entry.kind === "tool_result")
    const response = process.messages.find((message: any) => message.id === "dyn-1")

    expect(toolCall?.entry.kind).toBe("tool_call")
    if (!toolCall || toolCall.entry.kind !== "tool_call") throw new Error("missing tool call")
    expect(toolCall.entry.tool.toolKind).toBe("unknown_tool")
    expect(toolCall.entry.tool.toolName).toBe("custom_tool")
    expect(toolResult?.entry.kind).toBe("tool_result")
    expect(response).toEqual({
      id: "dyn-1",
      result: {
        contentItems: [{ type: "inputText", text: "Unsupported dynamic tool call: custom_tool" }],
        success: false,
      },
    })
  })

  test("offers Kanna tools on thread/start and routes their calls to the Kanna handler with the calling chat", async () => {
    const calls: Array<{ chatId: string; tool: string; args: JsonValue }> = []
    const process = new FakeCodexProcess((message, child) => {
      if (message.method === "initialize") {
        child.writeServerMessage({ id: message.id, result: { userAgent: "codex-test" } })
      } else if (message.method === "thread/start") {
        child.writeServerMessage({
          id: message.id,
          result: { thread: { id: "thread-1" }, model: "gpt-5.4", reasoningEffort: "high" },
        })
      } else if (message.method === "turn/start") {
        child.writeServerMessage({
          id: message.id,
          result: { turn: { id: "turn-1", status: "inProgress", error: null } },
        })
        for (const [id, tool] of [["dyn-kanna", "send_chat_message"], ["dyn-other", "custom_tool"]]) {
          child.writeServerMessage({
            id,
            method: "item/tool/call",
            params: { threadId: "thread-1", turnId: "turn-1", callId: id, tool, arguments: { to: "chat-2" } },
          })
        }
        child.writeServerMessage({
          method: "turn/completed",
          params: { threadId: "thread-1", turn: { id: "turn-1", status: "completed", error: null } },
        })
      }
    })
    const specs = [{ type: "function" as const, name: "send_chat_message", description: "Send", inputSchema: { type: "object" } }]
    const manager = new CodexAppServerManager({
      spawnProcess: () => process as never,
      kannaTools: {
        specs,
        call: async (chatId, tool, args) => {
          if (tool !== "send_chat_message") return null
          calls.push({ chatId, tool, args })
          return { text: "delivered", isError: false }
        },
      },
    })

    await manager.startSession({ chatId: "chat-1", cwd: "/tmp/project", model: "gpt-5.4", sessionToken: null })
    const turn = await manager.startTurn({ chatId: "chat-1", model: "gpt-5.4", content: "go", planMode: false, onToolRequest: async () => ({}) })
    await collectStream(turn.stream)

    const threadStart = process.messages.find((message: any) => message.method === "thread/start") as any
    expect(threadStart.params.dynamicTools).toEqual(specs)
    expect(calls).toEqual([{ chatId: "chat-1", tool: "send_chat_message", args: { to: "chat-2" } }])
    expect(process.messages.find((message: any) => message.id === "dyn-kanna")).toEqual({
      id: "dyn-kanna",
      result: { contentItems: [{ type: "inputText", text: "delivered" }], success: true },
    })
    expect(process.messages.find((message: any) => message.id === "dyn-other")).toEqual({
      id: "dyn-other",
      result: { contentItems: [{ type: "inputText", text: "Unsupported dynamic tool call: custom_tool" }], success: false },
    })
  })

  test("does not offer Kanna tools to a subagent session", async () => {
    const process = new FakeCodexProcess((message, child) => {
      if (message.method === "initialize") {
        child.writeServerMessage({ id: message.id, result: { userAgent: "codex-test" } })
      } else if (message.method === "thread/start") {
        child.writeServerMessage({
          id: message.id,
          result: { thread: { id: "thread-1" }, model: "gpt-5.4", reasoningEffort: "high" },
        })
      }
    })
    const manager = new CodexAppServerManager({
      spawnProcess: () => process as never,
      kannaTools: { specs: [], call: async () => null },
    })

    await manager.startSession({ chatId: "chat-1", scope: "sub:run-1", cwd: "/tmp/project", model: "gpt-5.4", sessionToken: null })

    const threadStart = process.messages.find((message: any) => message.method === "thread/start") as any
    expect(threadStart.params.dynamicTools).toBeUndefined()
  })

  test("answers requestUserInput requests with the official JSON-RPC result payload", async () => {
    const process = new FakeCodexProcess((message, child) => {
      if (message.method === "initialize") {
        child.writeServerMessage({ id: message.id, result: { userAgent: "codex-test" } })
      } else if (message.method === "thread/start") {
        child.writeServerMessage({
          id: message.id,
          result: { thread: { id: "thread-1" }, model: "gpt-5.4", reasoningEffort: "high" },
        })
      } else if (message.method === "turn/start") {
        child.writeServerMessage({
          id: message.id,
          result: { turn: { id: "turn-1", status: "inProgress", error: null } },
        })
        child.writeServerMessage({
          id: "req-1",
          method: "item/tool/requestUserInput",
          params: {
            threadId: "thread-1",
            turnId: "turn-1",
            itemId: "ask-1",
            questions: [
              {
                id: "runtime",
                header: "Runtime",
                question: "Which runtime?",
                isOther: false,
                isSecret: false,
                options: null,
              },
            ],
          },
        })
        child.writeServerMessage({
          method: "turn/completed",
          params: {
            threadId: "thread-1",
            turn: { id: "turn-1", status: "completed", error: null },
          },
        })
      }
    })

    const manager = new CodexAppServerManager({
      spawnProcess: () => process as never,
    })

    await manager.startSession({
      chatId: "chat-1",
      cwd: "/tmp/project",
      model: "gpt-5.4",
      sessionToken: null,
    })

    const turn = await manager.startTurn({
      chatId: "chat-1",
      model: "gpt-5.4",
      content: "ask me",
      planMode: false,
      onToolRequest: async () => ({
        questions: [{
          id: "runtime",
          question: "Which runtime?",
        }],
        answers: {
          runtime: "bun",
        },
      }),
    })

    const events = await collectStream(turn.stream)
    const askEntry = events.find((event) => event.type === "transcript" && event.entry.kind === "tool_call")
    expect(askEntry?.entry.tool.toolKind).toBe("ask_user_question")

    const response = process.messages.find((message: any) => message.id === "req-1")
    expect(response).toEqual({
      id: "req-1",
      result: {
        answers: {
          runtime: {
            answers: ["bun"],
          },
        },
      },
    })
  })

  test("falls back to question text when requestUserInput answers are keyed by prompt text", async () => {
    const process = new FakeCodexProcess((message, child) => {
      if (message.method === "initialize") {
        child.writeServerMessage({ id: message.id, result: { userAgent: "codex-test" } })
      } else if (message.method === "thread/start") {
        child.writeServerMessage({
          id: message.id,
          result: { thread: { id: "thread-1" }, model: "gpt-5.4", reasoningEffort: "high" },
        })
      } else if (message.method === "turn/start") {
        child.writeServerMessage({
          id: message.id,
          result: { turn: { id: "turn-1", status: "inProgress", error: null } },
        })
        child.writeServerMessage({
          id: "req-1",
          method: "item/tool/requestUserInput",
          params: {
            threadId: "thread-1",
            turnId: "turn-1",
            itemId: "ask-1",
            questions: [
              {
                id: "favorite_color",
                header: "Color",
                question: "What is your favorite color right now?",
                isOther: true,
                isSecret: false,
                options: [
                  { label: "Red", description: null },
                  { label: "Blue", description: null },
                ],
              },
            ],
          },
        })
        child.writeServerMessage({
          method: "turn/completed",
          params: {
            threadId: "thread-1",
            turn: { id: "turn-1", status: "completed", error: null },
          },
        })
      }
    })

    const manager = new CodexAppServerManager({
      spawnProcess: () => process as never,
    })

    await manager.startSession({
      chatId: "chat-1",
      cwd: "/tmp/project",
      model: "gpt-5.4",
      sessionToken: null,
    })

    const turn = await manager.startTurn({
      chatId: "chat-1",
      model: "gpt-5.4",
      content: "ask me",
      planMode: false,
      onToolRequest: async () => ({
        questions: [{
          id: "favorite_color",
          question: "What is your favorite color right now?",
        }],
        answers: {
          "What is your favorite color right now?": "Red",
        },
      }),
    })

    await collectStream(turn.stream)

    const response = process.messages.find((message: any) => message.id === "req-1")
    expect(response).toEqual({
      id: "req-1",
      result: {
        answers: {
          favorite_color: {
            answers: ["Red"],
          },
        },
      },
    })
  })

  test("infers multi-select Codex questions from prompt text and returns multiple answers", async () => {
    const process = new FakeCodexProcess((message, child) => {
      if (message.method === "initialize") {
        child.writeServerMessage({ id: message.id, result: { userAgent: "codex-test" } })
      } else if (message.method === "thread/start") {
        child.writeServerMessage({
          id: message.id,
          result: { thread: { id: "thread-1" }, model: "gpt-5.4", reasoningEffort: "high" },
        })
      } else if (message.method === "turn/start") {
        child.writeServerMessage({
          id: message.id,
          result: { turn: { id: "turn-1", status: "inProgress", error: null } },
        })
        child.writeServerMessage({
          id: "req-1",
          method: "item/tool/requestUserInput",
          params: {
            threadId: "thread-1",
            turnId: "turn-1",
            itemId: "ask-1",
            questions: [
              {
                id: "runtimes",
                header: "Runtime",
                question: "Select all runtimes that apply",
                isOther: true,
                isSecret: false,
                options: [
                  { label: "bun", description: null },
                  { label: "node", description: null },
                ],
              },
            ],
          },
        })
        child.writeServerMessage({
          method: "turn/completed",
          params: {
            threadId: "thread-1",
            turn: { id: "turn-1", status: "completed", error: null },
          },
        })
      }
    })

    const manager = new CodexAppServerManager({
      spawnProcess: () => process as never,
    })

    await manager.startSession({
      chatId: "chat-1",
      cwd: "/tmp/project",
      model: "gpt-5.4",
      sessionToken: null,
    })

    const turn = await manager.startTurn({
      chatId: "chat-1",
      model: "gpt-5.4",
      content: "ask me",
      planMode: false,
      onToolRequest: async ({ tool }): Promise<JsonValue> => {
        expect(tool.toolKind).toBe("ask_user_question")
        if (tool.toolKind !== "ask_user_question") {
          return {}
        }

        expect(tool.input.questions[0]?.multiSelect).toBe(true)

        return {
          questions: [{
            id: "runtimes",
            question: "Select all runtimes that apply",
            multiSelect: true,
          }],
          answers: {
            runtimes: ["bun", "node"],
          },
        }
      },
    })

    await collectStream(turn.stream)

    const response = process.messages.find((message: any) => message.id === "req-1")
    expect(response).toEqual({
      id: "req-1",
      result: {
        answers: {
          runtimes: {
            answers: ["bun", "node"],
          },
        },
      },
    })
  })

  test("sends approval decisions back to the app-server", async () => {
    const process = new FakeCodexProcess((message, child) => {
      if (message.method === "initialize") {
        child.writeServerMessage({ id: message.id, result: { userAgent: "codex-test" } })
      } else if (message.method === "thread/start") {
        child.writeServerMessage({
          id: message.id,
          result: { thread: { id: "thread-1" }, model: "gpt-5.4", reasoningEffort: "high" },
        })
      } else if (message.method === "turn/start") {
        child.writeServerMessage({
          id: message.id,
          result: { turn: { id: "turn-1", status: "inProgress", error: null } },
        })
        child.writeServerMessage({
          id: "approval-1",
          method: "item/commandExecution/requestApproval",
          params: {
            threadId: "thread-1",
            turnId: "turn-1",
            itemId: "call-1",
            command: "rm -rf .",
            cwd: "/tmp/project",
          },
        })
        child.writeServerMessage({
          method: "turn/completed",
          params: {
            threadId: "thread-1",
            turn: { id: "turn-1", status: "completed", error: null },
          },
        })
      }
    })

    const manager = new CodexAppServerManager({
      spawnProcess: () => process as never,
    })

    await manager.startSession({
      chatId: "chat-1",
      cwd: "/tmp/project",
      model: "gpt-5.4",
      sessionToken: null,
    })

    const turn = await manager.startTurn({
      chatId: "chat-1",
      model: "gpt-5.4",
      content: "approve something",
      planMode: false,
      onToolRequest: async () => ({}),
      onApprovalRequest: async () => "accept",
    })

    await collectStream(turn.stream)

    const response = process.messages.find((message: any) => message.id === "approval-1")
    expect(response).toEqual({
      id: "approval-1",
      result: {
        decision: "accept",
      },
    })
  })

  test("interrupt sends turn/interrupt for the active turn", async () => {
    const process = new FakeCodexProcess((message, child) => {
      if (message.method === "initialize") {
        child.writeServerMessage({ id: message.id, result: { userAgent: "codex-test" } })
      } else if (message.method === "thread/start") {
        child.writeServerMessage({
          id: message.id,
          result: { thread: { id: "thread-1" }, model: "gpt-5.4", reasoningEffort: "high" },
        })
      } else if (message.method === "turn/start") {
        child.writeServerMessage({
          id: message.id,
          result: { turn: { id: "turn-1", status: "inProgress", error: null } },
        })
      } else if (message.method === "turn/interrupt") {
        child.writeServerMessage({ id: message.id, result: {} })
      }
    })

    const manager = new CodexAppServerManager({
      spawnProcess: () => process as never,
    })

    await manager.startSession({
      chatId: "chat-1",
      cwd: "/tmp/project",
      model: "gpt-5.4",
      sessionToken: null,
    })

    const turn = await manager.startTurn({
      chatId: "chat-1",
      model: "gpt-5.4",
      content: "wait",
      planMode: false,
      onToolRequest: async () => ({}),
    })

    await turn.interrupt()

    const interruptRequest = process.messages.find((message: any) => message.method === "turn/interrupt") as
      | { id: string; method: "turn/interrupt"; params: { threadId: string; turnId: string } }
      | undefined
    expect(interruptRequest).toBeDefined()
    if (!interruptRequest) throw new Error("missing interrupt request")
    expect(interruptRequest).toEqual({
      id: interruptRequest.id,
      method: "turn/interrupt",
      params: {
        threadId: "thread-1",
        turnId: "turn-1",
      },
    })
  })

  test("steerTurn sends the text into the running turn and reports success", async () => {
    const process = new FakeCodexProcess((message, child) => {
      if (message.method === "initialize") {
        child.writeServerMessage({ id: message.id, result: { userAgent: "codex-test" } })
      } else if (message.method === "thread/start") {
        child.writeServerMessage({
          id: message.id,
          result: { thread: { id: "thread-1" }, model: "gpt-5.4", reasoningEffort: "high" },
        })
      } else if (message.method === "turn/start") {
        child.writeServerMessage({
          id: message.id,
          result: { turn: { id: "turn-1", status: "inProgress", error: null } },
        })
      } else if (message.method === "turn/steer") {
        child.writeServerMessage({ id: message.id, result: { turnId: "turn-1" } })
      }
    })
    const manager = new CodexAppServerManager({ spawnProcess: () => process as never })
    await manager.startSession({ chatId: "chat-1", cwd: "/tmp/project", model: "gpt-5.4", sessionToken: null })
    await manager.startTurn({ chatId: "chat-1", model: "gpt-5.4", content: "work", planMode: false, onToolRequest: async () => ({}) })

    expect(await manager.steerTurn("chat-1", "also check the logs", "queued-1")).toBe(true)

    const steer = process.messages.find((message: any) => message.method === "turn/steer") as any
    expect(steer.params).toEqual({
      threadId: "thread-1",
      expectedTurnId: "turn-1",
      input: [{ type: "text", text: "also check the logs", text_elements: [] }],
      clientUserMessageId: "queued-1",
    })
  })

  test("steerTurn reports failure when no turn is running or the app-server refuses", async () => {
    const process = new FakeCodexProcess((message, child) => {
      if (message.method === "initialize") {
        child.writeServerMessage({ id: message.id, result: { userAgent: "codex-test" } })
      } else if (message.method === "thread/start") {
        child.writeServerMessage({
          id: message.id,
          result: { thread: { id: "thread-1" }, model: "gpt-5.4", reasoningEffort: "high" },
        })
      } else if (message.method === "turn/start") {
        child.writeServerMessage({
          id: message.id,
          result: { turn: { id: "turn-1", status: "inProgress", error: null } },
        })
      } else if (message.method === "turn/steer") {
        child.writeServerMessage({ id: message.id, error: { message: "no active turn to steer" } })
      }
    })
    const manager = new CodexAppServerManager({ spawnProcess: () => process as never })
    expect(await manager.steerTurn("chat-1", "hello", "queued-1")).toBe(false)
    await manager.startSession({ chatId: "chat-1", cwd: "/tmp/project", model: "gpt-5.4", sessionToken: null })
    expect(await manager.steerTurn("chat-1", "hello", "queued-1")).toBe(false)
    await manager.startTurn({ chatId: "chat-1", model: "gpt-5.4", content: "work", planMode: false, onToolRequest: async () => ({}) })
    expect(await manager.steerTurn("chat-1", "hello", "queued-1")).toBe(false)
  })

  test("interrupt clears a pending exit-plan wait so a new turn can start immediately", async () => {
    let resolveToolRequest!: (value: JsonValue) => void

    const process = new FakeCodexProcess((message, child) => {
      if (message.method === "initialize") {
        child.writeServerMessage({ id: message.id, result: { userAgent: "codex-test" } })
      } else if (message.method === "thread/start") {
        child.writeServerMessage({
          id: message.id,
          result: { thread: { id: "thread-1" }, model: "gpt-5.4", reasoningEffort: "high" },
        })
      } else if (message.method === "turn/start") {
        if (message.params.input[0]?.text === "make a plan") {
          child.writeServerMessage({
            id: message.id,
            result: { turn: { id: "turn-plan", status: "completed", error: null } },
          })
          child.writeServerMessage({
            method: "turn/plan/updated",
            params: {
              threadId: "thread-1",
              turnId: "turn-plan",
              explanation: "Plan the work",
              plan: [{ step: "Inspect repo", status: "completed" }],
            },
          })
          child.writeServerMessage({
            method: "turn/completed",
            params: {
              threadId: "thread-1",
              turn: { id: "turn-plan", status: "completed", error: null },
            },
          })
        } else {
          child.writeServerMessage({
            id: message.id,
            result: { turn: { id: "turn-next", status: "completed", error: null } },
          })
          child.writeServerMessage({
            method: "turn/completed",
            params: {
              threadId: "thread-1",
              turn: { id: "turn-next", status: "completed", error: null },
            },
          })
        }
      }
    })

    const manager = new CodexAppServerManager({
      spawnProcess: () => process as never,
    })

    await manager.startSession({
      chatId: "chat-1",
      cwd: "/tmp/project",
      model: "gpt-5.4",
      sessionToken: null,
    })

    const turn = await manager.startTurn({
      chatId: "chat-1",
      model: "gpt-5.4",
      content: "make a plan",
      planMode: true,
      onToolRequest: async () => await new Promise((resolve) => {
        resolveToolRequest = resolve
      }),
    })

    const iterator = turn.stream[Symbol.asyncIterator]()
    await iterator.next()
    await iterator.next()
    await iterator.next()
    await turn.interrupt()

    const nextTurn = await manager.startTurn({
      chatId: "chat-1",
      model: "gpt-5.4",
      content: "continue",
      planMode: false,
      onToolRequest: async () => ({}),
    })

    await collectStream(nextTurn.stream)
    resolveToolRequest({})
  })

  test("emits an error result when the app-server exits mid-turn", async () => {
    const process = new FakeCodexProcess((message, child) => {
      if (message.method === "initialize") {
        child.writeServerMessage({ id: message.id, result: { userAgent: "codex-test" } })
      } else if (message.method === "thread/start") {
        child.writeServerMessage({
          id: message.id,
          result: { thread: { id: "thread-1" }, model: "gpt-5.4", reasoningEffort: "high" },
        })
      } else if (message.method === "turn/start") {
        child.writeServerMessage({
          id: message.id,
          result: { turn: { id: "turn-1", status: "inProgress", error: null } },
        })
        child.writeStderr("fatal: app-server crashed")
        child.closeWithCode(1)
      }
    })

    const manager = new CodexAppServerManager({
      spawnProcess: () => process as never,
    })

    await manager.startSession({
      chatId: "chat-1",
      cwd: "/tmp/project",
      model: "gpt-5.4",
      sessionToken: null,
    })

    const turn = await manager.startTurn({
      chatId: "chat-1",
      model: "gpt-5.4",
      content: "crash",
      planMode: false,
      onToolRequest: async () => ({}),
    })

    const events = await collectStream(turn.stream)
    const resultEvent = events.find((event) => event.type === "transcript" && event.entry.kind === "result")
    expect(resultEvent?.entry.subtype).toBe("error")
    expect(resultEvent?.entry.result).toContain("fatal: app-server crashed")
  })

  test("renders imageGeneration item as tool_call/tool_result", async () => {
    const process = new FakeCodexProcess((message, child) => {
      if (message.method === "initialize") {
        child.writeServerMessage({ id: message.id, result: { userAgent: "codex-test" } })
      } else if (message.method === "thread/start") {
        child.writeServerMessage({
          id: message.id,
          result: { thread: { id: "thread-img" }, model: "gpt-5.4", reasoningEffort: "high" },
        })
      } else if (message.method === "turn/start") {
        child.writeServerMessage({
          id: message.id,
          result: { turn: { id: "turn-img", status: "inProgress", error: null } },
        })
        child.writeServerMessage({
          method: "item/started",
          params: {
            threadId: "thread-img",
            turnId: "turn-img",
            item: {
              type: "imageGeneration",
              id: "ig-1",
              status: "inProgress",
              revisedPrompt: "A tom and jerry cartoon",
              result: "",
            },
          },
        })
        child.writeServerMessage({
          method: "item/completed",
          params: {
            threadId: "thread-img",
            turnId: "turn-img",
            item: {
              type: "imageGeneration",
              id: "ig-1",
              status: "completed",
              revisedPrompt: "A tom and jerry cartoon",
              result: "ig_07031bcd.png",
              savedPath: "/Users/x/.codex/generated_images/019e/ig_07031bcd.png",
            },
          },
        })
        child.writeServerMessage({
          method: "turn/completed",
          params: {
            threadId: "thread-img",
            turn: { id: "turn-img", status: "completed", error: null },
          },
        })
      }
    })

    const manager = new CodexAppServerManager({ spawnProcess: () => process as never })

    await manager.startSession({
      chatId: "chat-img",
      cwd: "/tmp/project",
      projectId: "proj-img",
      model: "gpt-5.4",
      sessionToken: null,
    })

    const turn = await manager.startTurn({
      chatId: "chat-img",
      model: "gpt-5.4",
      content: "draw tom and jerry",
      planMode: false,
      onToolRequest: async () => ({}),
    })

    const events = await collectStream(turn.stream)
    const toolCalls = events.filter((event) => event.type === "transcript" && event.entry.kind === "tool_call")
    const toolResults = events.filter((event) => event.type === "transcript" && event.entry.kind === "tool_result")

    expect(toolCalls).toHaveLength(1)
    expect(toolResults).toHaveLength(1)

    const call = toolCalls[0]
    if (call.entry.kind !== "tool_call") throw new Error("missing tool call")
    expect(call.entry.tool.toolName).toBe("ImageGeneration")
    expect(call.entry.tool.toolKind).toBe("image_generation")
    expect(call.entry.tool.toolId).toBe("ig-1")

    const result = toolResults[0]
    if (result.entry.kind !== "tool_result") throw new Error("missing tool result")
    expect(result.entry.toolId).toBe("ig-1")
    const content = result.entry.content as { contentUrl: string; relativePath: string; fileName: string }
    expect(content.fileName).toBe("ig_07031bcd.png")
    expect(content.relativePath).toBe("/Users/x/.codex/generated_images/019e/ig_07031bcd.png")
    expect(content.contentUrl).toBe(
      "/api/local-file?path=%2FUsers%2Fx%2F.codex%2Fgenerated_images%2F019e%2Fig_07031bcd.png",
    )
  })

  test("renders dynamicToolCall ImageGeneration with deferred call emission and project URL", async () => {
    const process = new FakeCodexProcess((message, child) => {
      if (message.method === "initialize") {
        child.writeServerMessage({ id: message.id, result: { userAgent: "codex-test" } })
      } else if (message.method === "thread/start") {
        child.writeServerMessage({
          id: message.id,
          result: { thread: { id: "thread-dig" }, model: "gpt-5.4", reasoningEffort: "high" },
        })
      } else if (message.method === "turn/start") {
        child.writeServerMessage({
          id: message.id,
          result: { turn: { id: "turn-dig", status: "inProgress", error: null } },
        })
        child.writeServerMessage({
          method: "item/started",
          params: {
            threadId: "thread-dig",
            turnId: "turn-dig",
            item: {
              type: "dynamicToolCall",
              id: "dig-1",
              tool: "ImageGeneration",
              arguments: { revisedPrompt: null, status: "in_progress" },
              status: "inProgress",
            },
          },
        })
        child.writeServerMessage({
          method: "item/completed",
          params: {
            threadId: "thread-dig",
            turnId: "turn-dig",
            item: {
              type: "dynamicToolCall",
              id: "dig-1",
              tool: "ImageGeneration",
              arguments: { revisedPrompt: "Tom chasing Jerry through a kitchen", status: "completed" },
              status: "completed",
              success: true,
              contentItems: [
                { type: "inputText", text: "generated_images/019e/ig_abc.png" },
              ],
            },
          },
        })
        child.writeServerMessage({
          method: "turn/completed",
          params: {
            threadId: "thread-dig",
            turn: { id: "turn-dig", status: "completed", error: null },
          },
        })
      }
    })

    const manager = new CodexAppServerManager({ spawnProcess: () => process as never })

    await manager.startSession({
      chatId: "chat-dig",
      cwd: "/tmp/project",
      projectId: "proj-dig",
      model: "gpt-5.4",
      sessionToken: null,
    })

    const turn = await manager.startTurn({
      chatId: "chat-dig",
      model: "gpt-5.4",
      content: "draw tom and jerry",
      planMode: false,
      onToolRequest: async () => ({}),
    })

    const events = await collectStream(turn.stream)
    const toolCalls = events.filter((event) => event.type === "transcript" && event.entry.kind === "tool_call")
    const toolResults = events.filter((event) => event.type === "transcript" && event.entry.kind === "tool_result")

    expect(toolCalls).toHaveLength(1)
    expect(toolResults).toHaveLength(1)

    const call = toolCalls[0]
    if (call.entry.kind !== "tool_call") throw new Error("missing tool call")
    expect(call.entry.tool.toolKind).toBe("image_generation")
    expect(call.entry.tool.toolName).toBe("ImageGeneration")
    const input = call.entry.tool.input as { revisedPrompt: string | null; status: string | undefined }
    expect(input.revisedPrompt).toBe("Tom chasing Jerry through a kitchen")
    expect(input.status).toBe("completed")

    const result = toolResults[0]
    if (result.entry.kind !== "tool_result") throw new Error("missing tool result")
    const content = result.entry.content as { contentUrl: string; relativePath: string; fileName: string }
    expect(content.relativePath).toBe("generated_images/019e/ig_abc.png")
    expect(content.fileName).toBe("ig_abc.png")
    expect(content.contentUrl).toBe("/api/projects/proj-dig/files/generated_images/019e/ig_abc.png/content")
  })

  test("relocates ImageGeneration absolute path outside project into .kanna/outputs", async () => {
    const projectRoot = mkdtempSync(join(tmpdir(), "kanna-codex-project-"))
    const externalRoot = mkdtempSync(join(tmpdir(), "kanna-codex-external-"))
    const externalImage = join(externalRoot, "ig_xyz.png")
    writeFileSync(externalImage, "fake-png-bytes")

    try {
      const process = new FakeCodexProcess((message, child) => {
        if (message.method === "initialize") {
          child.writeServerMessage({ id: message.id, result: { userAgent: "codex-test" } })
        } else if (message.method === "thread/start") {
          child.writeServerMessage({
            id: message.id,
            result: { thread: { id: "thread-ext" }, model: "gpt-5.4", reasoningEffort: "high" },
          })
        } else if (message.method === "turn/start") {
          child.writeServerMessage({
            id: message.id,
            result: { turn: { id: "turn-ext", status: "inProgress", error: null } },
          })
          child.writeServerMessage({
            method: "item/completed",
            params: {
              threadId: "thread-ext",
              turnId: "turn-ext",
              item: {
                type: "dynamicToolCall",
                id: "dig-ext",
                tool: "ImageGeneration",
                arguments: { revisedPrompt: "cat", status: "completed" },
                status: "completed",
                success: true,
                contentItems: [
                  { type: "inputText", text: externalImage },
                ],
              },
            },
          })
          child.writeServerMessage({
            method: "turn/completed",
            params: {
              threadId: "thread-ext",
              turn: { id: "turn-ext", status: "completed", error: null },
            },
          })
        }
      })

      const manager = new CodexAppServerManager({ spawnProcess: () => process as never })

      await manager.startSession({
        chatId: "chat-ext",
        cwd: projectRoot,
        projectId: "proj-ext",
        model: "gpt-5.4",
        sessionToken: null,
      })

      const turn = await manager.startTurn({
        chatId: "chat-ext",
        model: "gpt-5.4",
        content: "draw cat",
        planMode: false,
        onToolRequest: async () => ({}),
      })

      const events = await collectStream(turn.stream)
      const toolResults = events.filter((event) => event.type === "transcript" && event.entry.kind === "tool_result")
      expect(toolResults).toHaveLength(1)

      const result = toolResults[0]
      if (result.entry.kind !== "tool_result") throw new Error("missing tool result")
      const content = result.entry.content as { contentUrl: string; relativePath: string; fileName: string }
      expect(content.relativePath).toBe(".kanna/outputs/ig_xyz.png")
      expect(content.fileName).toBe("ig_xyz.png")
      expect(content.contentUrl).toBe("/api/projects/proj-ext/files/.kanna/outputs/ig_xyz.png/content")

      const copiedAbs = join(projectRoot, ".kanna/outputs/ig_xyz.png")
      expect(existsSync(copiedAbs)).toBe(true)
      expect(readFileSync(copiedAbs, "utf8")).toBe("fake-png-bytes")
    } finally {
      rmSync(projectRoot, { recursive: true, force: true })
      rmSync(externalRoot, { recursive: true, force: true })
    }
  })

  test("marks ImageGeneration result as error when projectId is missing", async () => {
    const process = new FakeCodexProcess((message, child) => {
      if (message.method === "initialize") {
        child.writeServerMessage({ id: message.id, result: { userAgent: "codex-test" } })
      } else if (message.method === "thread/start") {
        child.writeServerMessage({
          id: message.id,
          result: { thread: { id: "thread-noproj" }, model: "gpt-5.4", reasoningEffort: "high" },
        })
      } else if (message.method === "turn/start") {
        child.writeServerMessage({
          id: message.id,
          result: { turn: { id: "turn-noproj", status: "inProgress", error: null } },
        })
        child.writeServerMessage({
          method: "item/completed",
          params: {
            threadId: "thread-noproj",
            turnId: "turn-noproj",
            item: {
              type: "dynamicToolCall",
              id: "dig-np",
              tool: "ImageGeneration",
              arguments: { revisedPrompt: "no project case", status: "completed" },
              status: "completed",
              success: true,
              contentItems: [
                { type: "inputText", text: "generated_images/np.png" },
              ],
            },
          },
        })
        child.writeServerMessage({
          method: "turn/completed",
          params: {
            threadId: "thread-noproj",
            turn: { id: "turn-noproj", status: "completed", error: null },
          },
        })
      }
    })

    const manager = new CodexAppServerManager({ spawnProcess: () => process as never })

    await manager.startSession({
      chatId: "chat-noproj",
      cwd: "/tmp/project",
      projectId: null,
      model: "gpt-5.4",
      sessionToken: null,
    })

    const turn = await manager.startTurn({
      chatId: "chat-noproj",
      model: "gpt-5.4",
      content: "draw something",
      planMode: false,
      onToolRequest: async () => ({}),
    })

    const events = await collectStream(turn.stream)
    const toolResults = events.filter((event) => event.type === "transcript" && event.entry.kind === "tool_result")
    expect(toolResults).toHaveLength(1)
    const result = toolResults[0]
    if (result.entry.kind !== "tool_result") throw new Error("missing tool result")
    expect(result.entry.isError).toBe(true)
    const content = result.entry.content as { contentUrl: string; relativePath: string; fileName: string }
    expect(content.contentUrl).toBe("")
    expect(content.relativePath).toBe("generated_images/np.png")
  })

  test("emits placeholder tool_call for unknown ThreadItem types", async () => {
    const process = new FakeCodexProcess((message, child) => {
      if (message.method === "initialize") {
        child.writeServerMessage({ id: message.id, result: { userAgent: "codex-test" } })
      } else if (message.method === "thread/start") {
        child.writeServerMessage({
          id: message.id,
          result: { thread: { id: "thread-unk" }, model: "gpt-5.4", reasoningEffort: "high" },
        })
      } else if (message.method === "turn/start") {
        child.writeServerMessage({
          id: message.id,
          result: { turn: { id: "turn-unk", status: "inProgress", error: null } },
        })
        child.writeServerMessage({
          method: "item/started",
          params: {
            threadId: "thread-unk",
            turnId: "turn-unk",
            item: {
              type: "futureMysteryTool",
              id: "fm-1",
              detail: "totally new",
            },
          },
        })
        child.writeServerMessage({
          method: "item/completed",
          params: {
            threadId: "thread-unk",
            turnId: "turn-unk",
            item: {
              type: "futureMysteryTool",
              id: "fm-1",
              detail: "totally new",
            },
          },
        })
        child.writeServerMessage({
          method: "turn/completed",
          params: {
            threadId: "thread-unk",
            turn: { id: "turn-unk", status: "completed", error: null },
          },
        })
      }
    })

    const manager = new CodexAppServerManager({ spawnProcess: () => process as never })
    await manager.startSession({
      chatId: "chat-unk",
      cwd: "/tmp/project",
      model: "gpt-5.4",
      sessionToken: null,
    })
    const turn = await manager.startTurn({
      chatId: "chat-unk",
      model: "gpt-5.4",
      content: "do something",
      planMode: false,
      onToolRequest: async () => ({}),
    })

    const events = await collectStream(turn.stream)
    const toolCalls = events.filter((event) => event.type === "transcript" && event.entry.kind === "tool_call")
    const toolResults = events.filter((event) => event.type === "transcript" && event.entry.kind === "tool_result")

    expect(toolCalls).toHaveLength(1)
    const call = toolCalls[0]
    if (call.entry.kind !== "tool_call") throw new Error("missing tool call")
    expect(call.entry.tool.toolKind).toBe("unknown_tool")
    expect(call.entry.tool.toolName).toBe("FutureMysteryTool")
    expect(call.entry.tool.toolId).toBe("fm-1")

    expect(toolResults).toHaveLength(1)
    const result = toolResults[0]
    if (result.entry.kind !== "tool_result") throw new Error("missing tool result")
    expect(result.entry.toolId).toBe("fm-1")
  })

  test("suppresses empty agentMessage so the turn does not finish silently with no text", async () => {
    const process = new FakeCodexProcess((message, child) => {
      if (message.method === "initialize") {
        child.writeServerMessage({ id: message.id, result: { userAgent: "codex-test" } })
      } else if (message.method === "thread/start") {
        child.writeServerMessage({
          id: message.id,
          result: { thread: { id: "thread-empty" }, model: "gpt-5.4", reasoningEffort: "high" },
        })
      } else if (message.method === "turn/start") {
        child.writeServerMessage({
          id: message.id,
          result: { turn: { id: "turn-empty", status: "inProgress", error: null } },
        })
        child.writeServerMessage({
          method: "item/completed",
          params: {
            threadId: "thread-empty",
            turnId: "turn-empty",
            item: {
              type: "agentMessage",
              id: "am-1",
              text: "",
            },
          },
        })
        child.writeServerMessage({
          method: "turn/completed",
          params: {
            threadId: "thread-empty",
            turn: { id: "turn-empty", status: "completed", error: null },
          },
        })
      }
    })

    const manager = new CodexAppServerManager({ spawnProcess: () => process as never })
    await manager.startSession({
      chatId: "chat-empty",
      cwd: "/tmp/project",
      model: "gpt-5.4",
      sessionToken: null,
    })
    const turn = await manager.startTurn({
      chatId: "chat-empty",
      model: "gpt-5.4",
      content: "hi",
      planMode: false,
      onToolRequest: async () => ({}),
    })

    const events = await collectStream(turn.stream)
    const assistantTexts = events.filter(
      (event) => event.type === "transcript" && event.entry.kind === "assistant_text"
    )
    expect(assistantTexts).toHaveLength(0)
  })
})


function makeFakeSpawn() {
  let counter = 0
  return () => {
    const id = ++counter
    const process = new FakeCodexProcess((message, child) => {
      if (message.method === "initialize") {
        child.writeServerMessage({ id: message.id, result: { userAgent: "codex-test" } })
      } else if (message.method === "thread/start") {
        child.writeServerMessage({
          id: message.id,
          result: { thread: { id: `thread-${id}` }, model: "gpt-5", reasoningEffort: "high" },
        })
      }
    })
    return process as never
  }
}

describe("CodexAppServerManager — scope-keyed sessions", () => {
  test("startSession with different scopes creates parallel sessions for same chat", async () => {
    const manager = new CodexAppServerManager({ spawnProcess: makeFakeSpawn() })
    await manager.startSession({ chatId: "c1", scope: "main", cwd: "/tmp", model: "gpt-5", sessionToken: null })
    await manager.startSession({ chatId: "c1", scope: "sub:r1", cwd: "/tmp", model: "gpt-5", sessionToken: null })
    await manager.startSession({ chatId: "c1", scope: "sub:r2", cwd: "/tmp", model: "gpt-5", sessionToken: null })
    expect(manager.activeSessionCount()).toBe(3)
    manager.stopSession("c1", "sub:r1")
    expect(manager.activeSessionCount()).toBe(2)
    manager.stopSession("c1", "main")
    expect(manager.activeSessionCount()).toBe(1)
  })

  test("startSession without scope defaults to main (back-compat)", async () => {
    const manager = new CodexAppServerManager({ spawnProcess: makeFakeSpawn() })
    await manager.startSession({ chatId: "c1", cwd: "/tmp", model: "gpt-5", sessionToken: null })
    expect(manager.hasSession("c1", "main")).toBe(true)
    expect(manager.hasSession("c1", "sub:nope")).toBe(false)
  })

  test("stopAll terminates every scoped session, not just main", async () => {
    const manager = new CodexAppServerManager({ spawnProcess: makeFakeSpawn() })
    await manager.startSession({ chatId: "c1", scope: "main", cwd: "/tmp", model: "gpt-5", sessionToken: null })
    await manager.startSession({ chatId: "c1", scope: "sub:r1", cwd: "/tmp", model: "gpt-5", sessionToken: null })
    await manager.startSession({ chatId: "c2", scope: "sub:r2", cwd: "/tmp", model: "gpt-5", sessionToken: null })
    expect(manager.activeSessionCount()).toBe(3)
    manager.stopAll()
    expect(manager.activeSessionCount()).toBe(0)
  })

  test("startSession with empty sub: scope throws", async () => {
    const manager = new CodexAppServerManager({ spawnProcess: makeFakeSpawn() })
    const badScope = "sub:" as unknown as CodexSessionScope
    let err: unknown = null
    try {
      await manager.startSession({ chatId: "c1", scope: badScope, cwd: "/tmp", model: "gpt-5", sessionToken: null })
    } catch (e) {
      err = e
    }
    expect(err).toBeInstanceOf(Error)
    expect((err as Error).message).toMatch(/empty sub-id/)
  })
})

describe("CodexAppServerManager developer_instructions", () => {
  function makeProcessAndStart(): { process: FakeCodexProcess; manager: CodexAppServerManager } {
    const process = new FakeCodexProcess((message, child) => {
      if (message.method === "initialize") {
        child.writeServerMessage({ id: message.id, result: { userAgent: "codex-test" } })
      } else if (message.method === "thread/start" || message.method === "thread/resume" || message.method === "thread/fork") {
        child.writeServerMessage({
          id: message.id,
          result: { thread: { id: "thread-di" }, model: "gpt-5.5", reasoningEffort: "high" },
        })
      } else if (message.method === "turn/start") {
        child.writeServerMessage({
          id: message.id,
          result: { turn: { id: "turn-di", status: "completed", error: null } },
        })
        child.writeServerMessage({
          method: "turn/completed",
          params: {
            threadId: "thread-di",
            turn: { id: "turn-di", status: "completed", error: null },
          },
        })
      }
    })
    const manager = new CodexAppServerManager({ spawnProcess: () => process as never })
    return { process, manager }
  }

  type ThreadStartMessage = {
    method: "thread/start"
    params: { developerInstructions?: string | null }
  }

  type TurnStartMessage = {
    method: "turn/start"
    params: { collaborationMode?: unknown }
  }

  function lastThreadStart(process: FakeCodexProcess): ThreadStartMessage | undefined {
    return process.messages.find((m: any) => m.method === "thread/start") as ThreadStartMessage | undefined
  }

  type ThreadReopenMessage = {
    method: "thread/resume" | "thread/fork"
    params: { developerInstructions?: string | null; threadId: string; dynamicTools?: unknown }
  }

  function threadRequest(process: FakeCodexProcess, method: ThreadReopenMessage["method"]): ThreadReopenMessage | undefined {
    return process.messages.find((m: any) => m.method === method) as ThreadReopenMessage | undefined
  }

  async function reopenSession(
    manager: CodexAppServerManager,
    reopen: { sessionToken: string } | { pendingForkSessionToken: string },
    developerInstructions?: string,
  ): Promise<void> {
    await manager.startSession({
      chatId: "chat-di",
      cwd: "/tmp/project",
      model: "gpt-5.5",
      sessionToken: null,
      ...reopen,
      developerInstructions,
    })
  }

  function lastTurnStart(process: FakeCodexProcess): TurnStartMessage | undefined {
    return process.messages.find((m: any) => m.method === "turn/start") as TurnStartMessage | undefined
  }

  async function runOneTurn(
    manager: CodexAppServerManager,
    developerInstructions?: string,
  ): Promise<void> {
    await manager.startSession({
      chatId: "chat-di",
      cwd: "/tmp/project",
      model: "gpt-5.5",
      serviceTier: "fast",
      sessionToken: null,
      developerInstructions,
    })
    const turn = await manager.startTurn({
      chatId: "chat-di",
      model: "gpt-5.5",
      content: "go",
      planMode: false,
      onToolRequest: async () => ({}),
    })
    await collectStream(turn.stream)
  }

  test("forwards developerInstructions verbatim on thread/start", async () => {
    const { process, manager } = makeProcessAndStart()
    await runOneTurn(manager, "Prefer pumped-go.")
    expect(lastThreadStart(process)?.params.developerInstructions).toBe("Prefer pumped-go.")
  })

  test("sends null on thread/start when developerInstructions omitted", async () => {
    const { process, manager } = makeProcessAndStart()
    await runOneTurn(manager)
    expect(lastThreadStart(process)?.params.developerInstructions).toBeNull()
  })

  test("sends null on thread/start when developerInstructions is whitespace-only", async () => {
    const { process, manager } = makeProcessAndStart()
    await runOneTurn(manager, "   \n  ")
    expect(lastThreadStart(process)?.params.developerInstructions).toBeNull()
  })

  test("trims surrounding whitespace before forwarding to thread/start", async () => {
    const { process, manager } = makeProcessAndStart()
    await runOneTurn(manager, "  Be concise.  \n")
    expect(lastThreadStart(process)?.params.developerInstructions).toBe("Be concise.")
  })

  test("sends trimmed developerInstructions on thread/resume", async () => {
    const { process, manager } = makeProcessAndStart()
    await reopenSession(manager, { sessionToken: "thread-old" }, "  Be concise.  \n")
    expect(threadRequest(process, "thread/resume")?.params.threadId).toBe("thread-old")
    expect(threadRequest(process, "thread/resume")?.params.developerInstructions).toBe("Be concise.")
    expect(lastThreadStart(process)).toBeUndefined()
  })

  test("sends trimmed developerInstructions on thread/fork", async () => {
    const { process, manager } = makeProcessAndStart()
    await reopenSession(manager, { pendingForkSessionToken: "thread-src" }, "  Be concise.  \n")
    expect(threadRequest(process, "thread/fork")?.params.threadId).toBe("thread-src")
    expect(threadRequest(process, "thread/fork")?.params.developerInstructions).toBe("Be concise.")
  })

  test("sends null on thread/resume and thread/fork when developerInstructions omitted", async () => {
    const resumed = makeProcessAndStart()
    await reopenSession(resumed.manager, { sessionToken: "thread-old" })
    expect(threadRequest(resumed.process, "thread/resume")?.params.developerInstructions).toBeNull()
    const forked = makeProcessAndStart()
    await reopenSession(forked.manager, { pendingForkSessionToken: "thread-src" })
    expect(threadRequest(forked.process, "thread/fork")?.params.developerInstructions).toBeNull()
  })

  test("thread/resume and thread/fork carry no dynamicTools", async () => {
    const resumed = makeProcessAndStart()
    await reopenSession(resumed.manager, { sessionToken: "thread-old" }, "x")
    expect(threadRequest(resumed.process, "thread/resume")?.params).not.toHaveProperty("dynamicTools")
    const forked = makeProcessAndStart()
    await reopenSession(forked.manager, { pendingForkSessionToken: "thread-src" }, "x")
    expect(threadRequest(forked.process, "thread/fork")?.params).not.toHaveProperty("dynamicTools")
  })

  test("turn/start carries no collaborationMode", async () => {
    const { process, manager } = makeProcessAndStart()
    await runOneTurn(manager, "Some instructions.")
    expect(lastTurnStart(process)?.params.collaborationMode).toBeUndefined()
  })


  test("codex snapshot omits cost when resolver returns null", () => {
    const snap = normalizeCodexTokenUsage(
      { tokenUsage: { last_token_usage: { input_tokens: 1000, output_tokens: 0, total_tokens: 1000 } } } as never,
      () => null,
    )
    expect(snap?.costUsd).toBeUndefined()
  })
})

describe("CodexAppServerManager failed-turn classification", () => {
  async function runFailingTurn(error: unknown) {
    const process = new FakeCodexProcess((message, child) => {
      if (message.method === "initialize") {
        child.writeServerMessage({ id: message.id, result: { userAgent: "codex-test" } })
      } else if (message.method === "thread/start") {
        child.writeServerMessage({
          id: message.id,
          result: { thread: { id: "thread-fail" }, model: "gpt-5.6-sol", reasoningEffort: "high" },
        })
      } else if (message.method === "turn/start") {
        child.writeServerMessage({
          id: message.id,
          result: { turn: { id: "turn-fail", status: "inProgress", error: null } },
        })
        child.writeServerMessage({
          method: "turn/completed",
          params: {
            threadId: "thread-fail",
            turn: { id: "turn-fail", status: "failed", error },
          },
        })
      }
    })

    const manager = new CodexAppServerManager({ spawnProcess: () => process as never })
    await manager.startSession({
      chatId: "chat-fail",
      cwd: "/tmp/project",
      model: "gpt-5.6-sol",
      sessionToken: null,
    })
    const turn = await manager.startTurn({
      chatId: "chat-fail",
      model: "gpt-5.6-sol",
      content: "Hello",
      planMode: false,
      onToolRequest: async () => ({}),
    })

    const events = await collectStream(turn.stream)
    const resultEvent = events.find(
      (event: any) => event.type === "transcript" && event.entry.kind === "result",
    )
    if (!resultEvent) throw new Error("missing result event")
    return resultEvent.entry
  }

  test("carries the serverOverloaded tag onto the result entry", async () => {
    const entry = await runFailingTurn({
      message: "Selected model is at capacity. Please try a different model.",
      codexErrorInfo: "serverOverloaded",
      additionalDetails: null,
    })

    expect(entry.subtype).toBe("error")
    expect(entry.isError).toBe(true)
    expect(entry.result).toBe("Selected model is at capacity. Please try a different model.")
    expect(entry.codexErrorInfo).toBe("serverOverloaded")
  })

  test("flattens an object-shaped variant to its tag", async () => {
    const entry = await runFailingTurn({
      message: "stream disconnected",
      codexErrorInfo: { responseStreamDisconnected: { httpStatusCode: 502 } },
      additionalDetails: null,
    })

    expect(entry.codexErrorInfo).toBe("responseStreamDisconnected")
  })

  test("omits the tag when an older app-server sends no codexErrorInfo", async () => {
    const entry = await runFailingTurn({ message: "boom" })

    expect(entry.isError).toBe(true)
    expect(entry.result).toBe("boom")
    expect(entry.codexErrorInfo).toBeUndefined()
  })

  test("omits the tag for a variant it does not recognise", async () => {
    const entry = await runFailingTurn({
      message: "boom",
      codexErrorInfo: "someFutureVariant",
    })

    expect(entry.codexErrorInfo).toBeUndefined()
  })

  test("a successful turn carries no tag", async () => {
    const process = new FakeCodexProcess((message, child) => {
      if (message.method === "initialize") {
        child.writeServerMessage({ id: message.id, result: { userAgent: "codex-test" } })
      } else if (message.method === "thread/start") {
        child.writeServerMessage({
          id: message.id,
          result: { thread: { id: "thread-ok" }, model: "gpt-5.6-sol", reasoningEffort: "high" },
        })
      } else if (message.method === "turn/start") {
        child.writeServerMessage({
          id: message.id,
          result: { turn: { id: "turn-ok", status: "inProgress", error: null } },
        })
        child.writeServerMessage({
          method: "turn/completed",
          params: { threadId: "thread-ok", turn: { id: "turn-ok", status: "completed", error: null } },
        })
      }
    })

    const manager = new CodexAppServerManager({ spawnProcess: () => process as never })
    await manager.startSession({
      chatId: "chat-ok",
      cwd: "/tmp/project",
      model: "gpt-5.6-sol",
      sessionToken: null,
    })
    const turn = await manager.startTurn({
      chatId: "chat-ok",
      model: "gpt-5.6-sol",
      content: "Hello",
      planMode: false,
      onToolRequest: async () => ({}),
    })

    const events = await collectStream(turn.stream)
    const resultEvent = events.find(
      (event: any) => event.type === "transcript" && event.entry.kind === "result",
    )
    if (!resultEvent) throw new Error("missing result event")

    expect(resultEvent.entry.subtype).toBe("success")
    expect(resultEvent.entry.codexErrorInfo).toBeUndefined()
  })
})

describe("CodexAppServerManager retryable error notifications", () => {
  function buildProcess(onTurnStart: (message: any, child: FakeCodexProcess) => void) {
    return new FakeCodexProcess((message, child) => {
      if (message.method === "initialize") {
        child.writeServerMessage({ id: message.id, result: { userAgent: "codex-test" } })
      } else if (message.method === "thread/start") {
        child.writeServerMessage({
          id: message.id,
          result: { thread: { id: "thread-retry" }, model: "gpt-5.6-sol", reasoningEffort: "high" },
        })
      } else if (message.method === "turn/start") {
        child.writeServerMessage({
          id: message.id,
          result: { turn: { id: "turn-retry", status: "inProgress", error: null } },
        })
        onTurnStart(message, child)
      }
    })
  }

  async function collectTurn(process: FakeCodexProcess) {
    const manager = new CodexAppServerManager({ spawnProcess: () => process as never })
    await manager.startSession({
      chatId: "chat-retry",
      cwd: "/tmp/project",
      model: "gpt-5.6-sol",
      sessionToken: null,
    })
    const turn = await manager.startTurn({
      chatId: "chat-retry",
      model: "gpt-5.6-sol",
      content: "Hello",
      planMode: false,
      onToolRequest: async () => ({}),
    })
    return collectStream(turn.stream)
  }

  test("does not end the turn while codex is retrying internally", async () => {
    const process = buildProcess((_message, child) => {
      child.writeServerMessage({
        method: "error",
        params: {
          error: {
            message: "Reconnecting... 1/5",
            codexErrorInfo: { responseStreamDisconnected: { httpStatusCode: null } },
          },
          willRetry: true,
          threadId: "thread-retry",
          turnId: "turn-retry",
        },
      })
      child.writeServerMessage({
        method: "turn/completed",
        params: {
          threadId: "thread-retry",
          turn: { id: "turn-retry", status: "completed", error: null },
        },
      })
    })

    const events = await collectTurn(process)
    const results = events.filter(
      (event: any) => event.type === "transcript" && event.entry.kind === "result",
    )

    expect(results).toHaveLength(1)
    expect(results[0].entry.subtype).toBe("success")
    expect(results[0].entry.isError).toBe(false)
  })

  test("ends the turn when codex says it will not retry", async () => {
    const process = buildProcess((_message, child) => {
      child.writeServerMessage({
        method: "error",
        params: {
          error: { message: "stream failed for good", codexErrorInfo: "internalServerError" },
          willRetry: false,
          threadId: "thread-retry",
          turnId: "turn-retry",
        },
      })
    })

    const events = await collectTurn(process)
    const results = events.filter(
      (event: any) => event.type === "transcript" && event.entry.kind === "result",
    )

    expect(results).toHaveLength(1)
    expect(results[0].entry.isError).toBe(true)
    expect(results[0].entry.result).toBe("stream failed for good")
    expect(results[0].entry.codexErrorInfo).toBe("internalServerError")
  })

  test("treats a missing willRetry as terminal", async () => {
    const process = buildProcess((_message, child) => {
      child.writeServerMessage({
        method: "error",
        params: {
          error: { message: "legacy app-server error" },
          threadId: "thread-retry",
          turnId: "turn-retry",
        },
      })
    })

    const events = await collectTurn(process)
    const results = events.filter(
      (event: any) => event.type === "transcript" && event.entry.kind === "result",
    )

    expect(results).toHaveLength(1)
    expect(results[0].entry.isError).toBe(true)
  })
})

describe("CodexAppServerManager child thread notifications", () => {
  const MAIN_THREAD = "thread-main"
  const CHILD_THREAD = "thread-2"

  function buildProcess(onTurnStart: (message: any, child: FakeCodexProcess, turnNumber: number) => void) {
    let turnNumber = 0
    return new FakeCodexProcess((message, child) => {
      if (message.method === "initialize") {
        child.writeServerMessage({ id: message.id, result: { userAgent: "codex-test" } })
      } else if (message.method === "thread/start") {
        child.writeServerMessage({
          id: message.id,
          result: { thread: { id: MAIN_THREAD }, model: "gpt-5.6-sol", reasoningEffort: "high" },
        })
      } else if (message.method === "turn/start") {
        turnNumber += 1
        child.writeServerMessage({
          id: message.id,
          result: { turn: { id: `turn-${turnNumber}`, status: "inProgress", error: null } },
        })
        onTurnStart(message, child, turnNumber)
      }
    })
  }

  async function startManager(process: FakeCodexProcess) {
    const manager = new CodexAppServerManager({ spawnProcess: () => process as never })
    await manager.startSession({
      chatId: "chat-child",
      cwd: "/tmp/project",
      model: "gpt-5.6-sol",
      sessionToken: null,
    })
    return manager
  }

  function startTurn(manager: CodexAppServerManager) {
    return manager.startTurn({
      chatId: "chat-child",
      model: "gpt-5.6-sol",
      content: "Hello",
      planMode: false,
      onToolRequest: async () => ({}),
    })
  }

  function agentMessage(threadId: string, id: string, text: string) {
    return {
      method: "item/completed",
      params: {
        threadId,
        turnId: "turn-1",
        item: { type: "agentMessage", id, text, phase: "final_answer" },
      },
    }
  }

  function turnCompleted(threadId: string) {
    return {
      method: "turn/completed",
      params: { threadId, turn: { id: "turn-1", status: "completed", error: null } },
    }
  }

  test("a sub-agent thread's final answer and turn/completed do not end the main turn or enter its transcript", async () => {
    const process = buildProcess((_message, child) => {
      child.writeServerMessage(agentMessage(CHILD_THREAD, "child-msg", "child answer"))
      child.writeServerMessage(turnCompleted(CHILD_THREAD))
      child.writeServerMessage(agentMessage(MAIN_THREAD, "main-msg", "main answer"))
      child.writeServerMessage(turnCompleted(MAIN_THREAD))
    })
    const manager = await startManager(process)

    const events = await collectStream((await startTurn(manager)).stream)
    const entries = events.filter((event: any) => event.type === "transcript").map((event: any) => event.entry)
    const texts = entries.filter((entry: any) => entry.kind === "assistant_text").map((entry: any) => entry.text)
    const results = entries.filter((entry: any) => entry.kind === "result")

    expect(texts).toEqual(["main answer"])
    expect(results).toHaveLength(1)
    expect(results[0].subtype).toBe("success")
  })

  test("a sub-agent thread's error does not fail the main turn", async () => {
    const process = buildProcess((_message, child) => {
      child.writeServerMessage({
        method: "error",
        params: {
          error: { message: "child failed", codexErrorInfo: "internalServerError" },
          willRetry: false,
          threadId: CHILD_THREAD,
          turnId: "turn-child",
        },
      })
      child.writeServerMessage(agentMessage(MAIN_THREAD, "main-msg", "main answer"))
      child.writeServerMessage(turnCompleted(MAIN_THREAD))
    })
    const manager = await startManager(process)

    const events = await collectStream((await startTurn(manager)).stream)
    const results = events
      .filter((event: any) => event.type === "transcript" && event.entry.kind === "result")
      .map((event: any) => event.entry)

    expect(results).toHaveLength(1)
    expect(results[0].subtype).toBe("success")
    expect(results[0].isError).toBe(false)
  })

  test("a sub-agent thread/started does not redirect the next turn/start away from the main thread", async () => {
    const process = buildProcess((_message, child, turnNumber) => {
      if (turnNumber === 1) {
        child.writeServerMessage({
          method: "thread/started",
          params: { thread: { id: CHILD_THREAD } },
        })
      }
      child.writeServerMessage(turnCompleted(MAIN_THREAD))
    })
    const manager = await startManager(process)

    await collectStream((await startTurn(manager)).stream)
    await collectStream((await startTurn(manager)).stream)

    const turnStartThreadIds = process.messages
      .filter((message: any) => message.method === "turn/start")
      .map((message: any) => message.params.threadId)
    expect(turnStartThreadIds).toEqual([MAIN_THREAD, MAIN_THREAD])
  })
})


describe("CodexAppServerManager boundary", () => {
  const WORKSPACE = {
    kind: "workspace" as const,
    writeRoots: ["/tmp/project", "/tmp/stack-root"],
    readRoots: null,
    allowedDomains: null,
  }

  function codexServer(onTurnStart?: (message: any, child: FakeCodexProcess) => void, onResponse?: (message: any, child: FakeCodexProcess) => void) {
    const process: FakeCodexProcess = new FakeCodexProcess((message, child) => {
      if (message.method === "initialize") {
        child.writeServerMessage({ id: message.id, result: { userAgent: "codex-test" } })
      } else if (message.method === "thread/start" || message.method === "thread/resume" || message.method === "thread/fork") {
        child.writeServerMessage({ id: message.id, result: { thread: { id: "thread-1" }, model: "gpt-5.4", reasoningEffort: "high" } })
      } else if (message.method === "turn/start") {
        child.writeServerMessage({ id: message.id, result: { turn: { id: "turn-1", status: "inProgress", error: null } } })
        onTurnStart?.(message, child)
      } else if (message.method === undefined) {
        onResponse?.(message, child)
      }
    })
    return { process, manager: new CodexAppServerManager({ spawnProcess: () => process as never }) }
  }

  const completeTurn = (child: FakeCodexProcess) =>
    child.writeServerMessage({ method: "turn/completed", params: { threadId: "thread-1", turn: { id: "turn-1", status: "completed", error: null } } })

  const sentParams = (process: FakeCodexProcess, method: string) =>
    (process.messages.find((message: any) => message.method === method) as { params: Record<string, unknown> }).params

  async function runTurn(boundary?: typeof WORKSPACE | { kind: "workspace"; writeRoots: string[]; readRoots: null; allowedDomains: string[] }) {
    const { process, manager } = codexServer((_message, child) => completeTurn(child))
    await manager.startSession({ chatId: "chat-1", cwd: "/tmp/project", model: "gpt-5.4", sessionToken: null, ...(boundary ? { boundary } : {}) })
    const turn = await manager.startTurn({ chatId: "chat-1", model: "gpt-5.4", content: "go", planMode: false, onToolRequest: async () => ({}) })
    await collectStream(turn.stream)
    return process
  }

  test("a session with no boundary runs with full access and never asks, as before", async () => {
    const process = await runTurn()

    expect(sentParams(process, "thread/start")).toMatchObject({ sandbox: "danger-full-access", approvalPolicy: "never" })
    expect(sentParams(process, "turn/start")).toMatchObject({ approvalPolicy: "never" })
    expect(sentParams(process, "turn/start").sandboxPolicy).toBeUndefined()
    expect(sentParams(process, "thread/start")).not.toHaveProperty("approvalsReviewer")
    expect(sentParams(process, "turn/start")).not.toHaveProperty("approvalsReviewer")
  })

  test("a workspace boundary starts a workspace-write thread that asks before it steps outside, writing only to the boundary's roots", async () => {
    const process = await runTurn(WORKSPACE)

    expect(sentParams(process, "thread/start")).toMatchObject({ sandbox: "workspace-write", approvalPolicy: "on-request" })
    expect(sentParams(process, "turn/start")).toMatchObject({
      approvalPolicy: "on-request",
      sandboxPolicy: { type: "workspaceWrite", writableRoots: ["/tmp/project", "/tmp/stack-root"], networkAccess: true },
    })
  })

  test("a workspace boundary routes approvals to the user rather than Codex's auto reviewer on every thread and turn request", async () => {
    const started = await runTurn(WORKSPACE)
    expect(sentParams(started, "thread/start")).toMatchObject({ approvalsReviewer: "user" })
    expect(sentParams(started, "turn/start")).toMatchObject({ approvalsReviewer: "user" })

    for (const [method, reopen] of [["thread/resume", { sessionToken: "thread-old" }], ["thread/fork", { pendingForkSessionToken: "thread-src" }]] as const) {
      const { process, manager } = codexServer()
      await manager.startSession({ chatId: "chat-1", cwd: "/tmp/project", model: "gpt-5.4", sessionToken: null, ...reopen, boundary: WORKSPACE })
      expect(sentParams(process, method)).toMatchObject({ sandbox: "workspace-write", approvalPolicy: "on-request", approvalsReviewer: "user" })
    }
  })

  test("a network allowlist leaves the Codex sandbox with no network, since Codex cannot filter by domain", async () => {
    const process = await runTurn({ ...WORKSPACE, allowedDomains: ["github.com"] })

    expect(sentParams(process, "turn/start")).toMatchObject({ sandboxPolicy: { networkAccess: false } })
  })

  async function approvalRound(answer: string) {
    const approval = { id: "approval-1", method: "item/commandExecution/requestApproval", params: { threadId: "thread-1", turnId: "turn-1", itemId: "call-1", command: "rm -rf build", cwd: "/tmp/project" } }
    const { process, manager } = codexServer(
      (_message, child) => child.writeServerMessage(approval),
      (message, child) => { if (message.id === "approval-1") completeTurn(child) },
    )
    await manager.startSession({ chatId: "chat-1", cwd: "/tmp/project", model: "gpt-5.4", sessionToken: null, boundary: WORKSPACE })
    let release: (value: JsonValue) => void = () => {}
    let asked: (question: string) => void = () => {}
    const questionShown = new Promise<string>((resolve) => { asked = resolve })
    const turn = await manager.startTurn({
      chatId: "chat-1",
      model: "gpt-5.4",
      content: "go",
      planMode: false,
      onToolRequest: (request) => {
        asked(JSON.stringify(request.tool.input))
        return new Promise<JsonValue>((resolve) => { release = resolve })
      },
    })
    const question = await questionShown
    const answeredBeforeUser = process.messages.some((message: any) => message.id === "approval-1")
    release({ answers: { "call-1": answer } })
    await collectStream(turn.stream)
    const response = process.messages.find((message: any) => message.id === "approval-1") as { result: { decision: string } }
    return { question, answeredBeforeUser, decision: response.result.decision }
  }

  test("an approval request in a workspace session reaches the user and waits, with nothing approved on its own", async () => {
    const { question, answeredBeforeUser, decision } = await approvalRound("Allow once")

    expect(question).toContain("rm -rf build")
    expect(answeredBeforeUser).toBe(false)
    expect(decision).toBe("accept")
  })

  test("the user can approve for the rest of the session", async () => {
    expect((await approvalRound("Allow for this session")).decision).toBe("acceptForSession")
  })

  test("a denial, or any answer that is not an approval, declines the request", async () => {
    expect((await approvalRound("Deny")).decision).toBe("decline")
    expect((await approvalRound("something else")).decision).toBe("decline")
  })

  async function serverRequestRound(request: { id: string; method: string; params: Record<string, unknown> }, answer = "Allow once") {
    const { process, manager } = codexServer(
      (_message, child) => child.writeServerMessage(request),
      (message, child) => { if (message.id === request.id) completeTurn(child) },
    )
    await manager.startSession({ chatId: "chat-1", cwd: "/tmp/project", model: "gpt-5.4", sessionToken: null, boundary: WORKSPACE })
    const questions: string[] = []
    const turn = await manager.startTurn({
      chatId: "chat-1",
      model: "gpt-5.4",
      content: "go",
      planMode: false,
      onToolRequest: async (toolRequest) => {
        const shown = JSON.stringify(toolRequest.tool.input)
        questions.push(shown)
        const questionIds = [...shown.matchAll(/"id":"([^"]+)"/g)].map((match) => match[1])
        return { answers: Object.fromEntries(questionIds.map((id) => [id, answer])) }
      },
    })
    await collectStream(turn.stream)
    const reply = process.messages.find((message: any) => message.id === request.id && message.method === undefined)
    return { questions, reply }
  }

  const mcpToolApproval = {
    id: "elicit-1",
    method: "mcpServer/elicitation/request",
    params: {
      threadId: "thread-1",
      turnId: "turn-1",
      serverName: "github",
      mode: "form",
      message: "Allow the github MCP server to run tool \"create_issue\"?",
      requestedSchema: { type: "object", properties: {} },
      _meta: { codex_approval_kind: "mcp_tool_call" },
    },
  }

  test("an MCP tool approval in a workspace session asks the user once and accepts when allowed", async () => {
    const { questions, reply } = await serverRequestRound(mcpToolApproval, "Allow once")

    expect(questions).toHaveLength(1)
    expect(questions[0]).toContain("github")
    expect(questions[0]).toContain("create_issue")
    expect(reply).toMatchObject({ result: { action: "accept" } })
    expect(reply).not.toHaveProperty("result._meta.persist")
  })

  test("an MCP tool approval allowed for the session asks Codex to remember it for the session", async () => {
    const { reply } = await serverRequestRound(mcpToolApproval, "Allow for this session")

    expect(reply).toMatchObject({ result: { action: "accept", _meta: { persist: "session" } } })
  })

  test("a denied MCP tool approval, or any answer that is not an approval, declines the call", async () => {
    expect((await serverRequestRound(mcpToolApproval, "Deny")).reply).toMatchObject({ result: { action: "decline" } })
    expect((await serverRequestRound(mcpToolApproval, "something else")).reply).toMatchObject({ result: { action: "decline" } })
  })

  test("an MCP elicitation that is not a tool approval is declined without asking, since Kanna has no form for it", async () => {
    const formRequest = { ...mcpToolApproval, params: { ...mcpToolApproval.params, _meta: null } }
    const { questions, reply } = await serverRequestRound(formRequest)

    expect(questions).toHaveLength(0)
    expect(reply).toMatchObject({ result: { action: "decline" } })
  })

  test("a permissions request is answered with no extra permissions instead of left waiting", async () => {
    const { questions, reply } = await serverRequestRound({
      id: "permissions-1",
      method: "item/permissions/requestApproval",
      params: { threadId: "thread-1", turnId: "turn-1", itemId: "call-2", reason: "needs network" },
    })

    expect(questions).toHaveLength(0)
    expect(reply).toMatchObject({ result: { permissions: {}, scope: "turn" } })
  })

  test("a server request with a method Kanna does not know gets a method-not-found error instead of no reply", async () => {
    const { questions, reply } = await serverRequestRound({ id: "attest-1", method: "attestation/generate", params: { threadId: "thread-1" } })

    expect(questions).toHaveLength(0)
    expect(reply).toMatchObject({ error: { code: -32601 } })
    expect(reply).not.toHaveProperty("result")
  })

  test("changing a session's boundary starts a fresh app-server instead of reusing the old, wider one", async () => {
    const spawned: FakeCodexProcess[] = []
    const manager = new CodexAppServerManager({
      spawnProcess: () => {
        const { process } = codexServer()
        spawned.push(process)
        return process as never
      },
    })
    const args = { chatId: "chat-1", cwd: "/tmp/project", model: "gpt-5.4", sessionToken: null }

    await manager.startSession(args)
    await manager.startSession(args)
    await manager.startSession({ ...args, boundary: WORKSPACE })

    expect(spawned).toHaveLength(2)
  })
})

describe("CodexAppServerManager usage limits", () => {
  const RESETS_AT = 1_797_200_000
  const LATER_RESETS_AT = 1_797_800_000

  function exhausted(resetsAt: number | null) {
    return { usedPercent: 100, windowDurationMins: 300, resetsAt }
  }

  function snapshot(fields: Record<string, unknown>) {
    return { limitId: "codex", primary: null, secondary: null, ...fields }
  }

  function rateLimitsUpdated(fields: Record<string, unknown>) {
    return { method: "account/rateLimits/updated", params: { rateLimits: snapshot(fields) } }
  }

  function turnError(codexErrorInfo: string) {
    return {
      method: "error",
      params: {
        error: { message: "You've hit your usage limit.", codexErrorInfo },
        willRetry: false,
        threadId: "thread-limit",
        turnId: "turn-limit",
      },
    }
  }

  function failedTurnCompleted(codexErrorInfo: string) {
    return {
      method: "turn/completed",
      params: {
        threadId: "thread-limit",
        turn: { id: "turn-limit", status: "failed", error: { message: "You've hit your usage limit.", codexErrorInfo } },
      },
    }
  }

  function buildProcess(options: {
    beforeTurn?: unknown[]
    onTurnStart: unknown[]
    onRateLimitsRead?: (message: any, child: FakeCodexProcess) => void
  }) {
    return new FakeCodexProcess((message, child) => {
      if (message.method === "initialize") {
        child.writeServerMessage({ id: message.id, result: { userAgent: "codex-test" } })
      } else if (message.method === "thread/start") {
        child.writeServerMessage({
          id: message.id,
          result: { thread: { id: "thread-limit" }, model: "gpt-5.6-sol", reasoningEffort: "high" },
        })
        for (const notification of options.beforeTurn ?? []) child.writeServerMessage(notification)
      } else if (message.method === "turn/start") {
        child.writeServerMessage({
          id: message.id,
          result: { turn: { id: "turn-limit", status: "inProgress", error: null } },
        })
        for (const notification of options.onTurnStart) child.writeServerMessage(notification)
      } else if (message.method === "account/rateLimits/read") {
        options.onRateLimitsRead?.(message, child)
      }
    })
  }

  async function collectTurn(process: FakeCodexProcess) {
    const manager = new CodexAppServerManager({ spawnProcess: () => process as never })
    await manager.startSession({
      chatId: "chat-limit",
      cwd: "/tmp/project",
      model: "gpt-5.6-sol",
      sessionToken: null,
    })
    const turn = await manager.startTurn({
      chatId: "chat-limit",
      model: "gpt-5.6-sol",
      content: "Hello",
      planMode: false,
      onToolRequest: async () => ({}),
    })
    return collectStream(turn.stream)
  }

  function rateLimitEvents(events: any[]) {
    return events.filter((event) => event.type === "rate_limit")
  }

  function rateLimitReads(process: FakeCodexProcess) {
    return process.messages.filter((message: any) => message.method === "account/rateLimits/read")
  }

  test("yields the exhausted window's reset before the error result when the error notification reports a usage limit", async () => {
    const process = buildProcess({
      onTurnStart: [rateLimitsUpdated({ primary: exhausted(RESETS_AT) }), turnError("usageLimitExceeded")],
    })

    const events = await collectTurn(process)
    const kinds = events.map((event: any) => event.type === "transcript" ? event.entry.kind : event.type)

    expect(rateLimitEvents(events)).toEqual([{ type: "rate_limit", rateLimit: { resetAt: RESETS_AT * 1000, tz: "system" } }])
    expect(kinds.indexOf("rate_limit")).toBeLessThan(kinds.indexOf("result"))
    expect(rateLimitReads(process)).toHaveLength(0)
  })

  test("yields the reset when the usage limit fails the turn through turn/completed", async () => {
    const process = buildProcess({
      onTurnStart: [rateLimitsUpdated({ primary: exhausted(RESETS_AT) }), failedTurnCompleted("usageLimitExceeded")],
    })

    const events = await collectTurn(process)

    expect(rateLimitEvents(events)).toEqual([{ type: "rate_limit", rateLimit: { resetAt: RESETS_AT * 1000, tz: "system" } }])
  })

  test("yields one reset when Codex sends both the error notification and the failed turn/completed", async () => {
    const process = buildProcess({
      onTurnStart: [
        rateLimitsUpdated({ primary: exhausted(RESETS_AT) }),
        turnError("usageLimitExceeded"),
        failedTurnCompleted("usageLimitExceeded"),
      ],
    })

    const events = await collectTurn(process)

    expect(rateLimitEvents(events)).toHaveLength(1)
  })

  test("waits for the later reset when both windows are exhausted", async () => {
    const process = buildProcess({
      onTurnStart: [
        rateLimitsUpdated({ primary: exhausted(RESETS_AT), secondary: exhausted(LATER_RESETS_AT) }),
        turnError("usageLimitExceeded"),
      ],
    })

    const events = await collectTurn(process)

    expect(rateLimitEvents(events)).toEqual([{ type: "rate_limit", rateLimit: { resetAt: LATER_RESETS_AT * 1000, tz: "system" } }])
  })

  test("ignores a window that is not exhausted", async () => {
    const process = buildProcess({
      onTurnStart: [
        rateLimitsUpdated({
          primary: { usedPercent: 40, windowDurationMins: 300, resetsAt: LATER_RESETS_AT },
          secondary: exhausted(RESETS_AT),
        }),
        turnError("usageLimitExceeded"),
      ],
    })

    const events = await collectTurn(process)

    expect(rateLimitEvents(events)).toEqual([{ type: "rate_limit", rateLimit: { resetAt: RESETS_AT * 1000, tz: "system" } }])
  })

  test("keeps the snapshot Codex sent between turns", async () => {
    const process = buildProcess({
      beforeTurn: [rateLimitsUpdated({ primary: exhausted(RESETS_AT) })],
      onTurnStart: [turnError("usageLimitExceeded")],
    })

    const events = await collectTurn(process)

    expect(rateLimitEvents(events)).toEqual([{ type: "rate_limit", rateLimit: { resetAt: RESETS_AT * 1000, tz: "system" } }])
    expect(rateLimitReads(process)).toHaveLength(0)
  })

  test("asks account/rateLimits/read once when no snapshot has arrived and uses its answer", async () => {
    const process = buildProcess({
      onTurnStart: [turnError("usageLimitExceeded"), failedTurnCompleted("usageLimitExceeded")],
      onRateLimitsRead: (message, child) => {
        child.writeServerMessage({ id: message.id, result: { rateLimits: snapshot({ primary: exhausted(RESETS_AT) }) } })
      },
    })

    const events = await collectTurn(process)

    expect(rateLimitReads(process)).toHaveLength(1)
    expect(rateLimitEvents(events)).toEqual([{ type: "rate_limit", rateLimit: { resetAt: RESETS_AT * 1000, tz: "system" } }])
  })

  test("yields no reset but still ends the turn when account/rateLimits/read fails", async () => {
    const process = buildProcess({
      onTurnStart: [turnError("usageLimitExceeded")],
      onRateLimitsRead: (message, child) => {
        child.writeServerMessage({ id: message.id, error: { code: -32600, message: "not signed in with ChatGPT" } })
      },
    })

    const events = await collectTurn(process)
    const results = events.filter((event: any) => event.type === "transcript" && event.entry.kind === "result")

    expect(rateLimitEvents(events)).toHaveLength(0)
    expect(results).toHaveLength(1)
    expect(results[0].entry.codexErrorInfo).toBe("usageLimitExceeded")
  })

  test.each([
    ["a configured session budget", [rateLimitsUpdated({ primary: exhausted(RESETS_AT) }), turnError("sessionBudgetExceeded")]],
    ["an overloaded server", [rateLimitsUpdated({ primary: exhausted(RESETS_AT) }), turnError("serverOverloaded")]],
    ["depleted workspace credits", [
      rateLimitsUpdated({ primary: exhausted(RESETS_AT), rateLimitReachedType: "workspace_owner_credits_depleted" }),
      turnError("usageLimitExceeded"),
    ]],
    ["an exhausted window with no reset time", [rateLimitsUpdated({ primary: exhausted(null) }), turnError("usageLimitExceeded")]],
  ])("yields no reset for %s", async (_label, onTurnStart) => {
    const process = buildProcess({ onTurnStart })

    const events = await collectTurn(process)

    expect(rateLimitEvents(events)).toHaveLength(0)
    expect(events.some((event: any) => event.type === "transcript" && event.entry.kind === "result")).toBe(true)
  })
})
