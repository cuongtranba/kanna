import { describe, expect, test } from "vite-plus/test"
import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { fallbackTitleFromMessage, generateTitleForChat, generateTitleForChatDetailed } from "#server/generate-title.ts"
import { claudeStructuredOptions, envWithoutParentClaudeCode, getQuickResponseWorkspace, QuickResponseAdapter, runClaudeStructured } from "#server/quick-response.ts"
import { QUICK_RESPONSE_CLAUDE_MODEL } from "#shared/provider-model-types.ts"
import { OAuthTokenPool } from "#server/oauth-pool/oauth-token-pool.ts"
import type { OAuthTokenEntry } from "#shared/types.ts"
import type { JsonObject } from "#shared/json.ts"
import { QUICK_RESPONSE_CODEX_MODEL } from "#shared/provider-model-types.ts"

describe("QuickResponseAdapter", () => {
  test("returns the SDK structured result when configured and it validates", async () => {
    const adapter = new QuickResponseAdapter({
      readLlmProvider: async () => ({
        provider: "openai",
        apiKey: "test-key",
        model: "gpt-5-mini",
        baseUrl: "",
        resolvedBaseUrl: "https://api.openai.com/v1",
        enabled: true,
        warning: null,
        filePathDisplay: "~/.kanna/llm-provider.json",
      }),
      runOpenAIStructured: async () => ({ title: "SDK title" }),
      runClaudeStructured: async () => ({ title: "Claude title" }),
      runCodexStructured: async () => ({ title: "Codex title" }),
    })

    const result = await adapter.generateStructured({
      cwd: "/tmp/project",
      task: "title generation",
      prompt: "Generate a title",
      schema: {
        type: "object",
        properties: {
          title: { type: "string" },
        },
        required: ["title"],
        additionalProperties: false,
      },
      parse: (value) => {
        const output = value && typeof value === "object" ? value as { title?: unknown } : {}
        return typeof output.title === "string" ? output.title : null
      },
    })

    expect(result).toBe("SDK title")
  })

  test("returns the Claude structured result when it validates", async () => {
    const adapter = new QuickResponseAdapter({
      readLlmProvider: async () => ({
        provider: "openai",
        apiKey: "",
        model: "",
        baseUrl: "",
        resolvedBaseUrl: "https://api.openai.com/v1",
        enabled: false,
        warning: null,
        filePathDisplay: "~/.kanna/llm-provider.json",
      }),
      runClaudeStructured: async () => ({ title: "Claude title" }),
      runCodexStructured: async () => ({ title: "Codex title" }),
    })

    const result = await adapter.generateStructured({
      cwd: "/tmp/project",
      task: "title generation",
      prompt: "Generate a title",
      schema: {
        type: "object",
        properties: {
          title: { type: "string" },
        },
        required: ["title"],
        additionalProperties: false,
      },
      parse: (value) => {
        const output = value && typeof value === "object" ? value as { title?: unknown } : {}
        return typeof output.title === "string" ? output.title : null
      },
    })

    expect(result).toBe("Claude title")
  })

  test("falls back to Codex when Claude fails validation", async () => {
    const adapter = new QuickResponseAdapter({
      readLlmProvider: async () => ({
        provider: "openai",
        apiKey: "",
        model: "",
        baseUrl: "",
        resolvedBaseUrl: "https://api.openai.com/v1",
        enabled: false,
        warning: null,
        filePathDisplay: "~/.kanna/llm-provider.json",
      }),
      runClaudeStructured: async () => ({ bad: true }),
      runCodexStructured: async () => ({ title: "Codex title" }),
    })

    const result = await adapter.generateStructured({
      cwd: "/tmp/project",
      task: "title generation",
      prompt: "Generate a title",
      schema: {
        type: "object",
        properties: {
          title: { type: "string" },
        },
        required: ["title"],
        additionalProperties: false,
      },
      parse: (value) => {
        const output = value && typeof value === "object" ? value as { title?: unknown } : {}
        return typeof output.title === "string" ? output.title : null
      },
    })

    expect(result).toBe("Codex title")
  })

  test("falls back to Codex when Claude throws", async () => {
    const adapter = new QuickResponseAdapter({
      readLlmProvider: async () => ({
        provider: "openai",
        apiKey: "",
        model: "",
        baseUrl: "",
        resolvedBaseUrl: "https://api.openai.com/v1",
        enabled: false,
        warning: null,
        filePathDisplay: "~/.kanna/llm-provider.json",
      }),
      runClaudeStructured: async () => {
        throw new Error("Not authenticated")
      },
      runCodexStructured: async () => ({ title: "Codex title" }),
    })

    const result = await adapter.generateStructured({
      cwd: "/tmp/project",
      task: "title generation",
      prompt: "Generate a title",
      schema: {
        type: "object",
        properties: {
          title: { type: "string" },
        },
        required: ["title"],
        additionalProperties: false,
      },
      parse: (value) => {
        const output = value && typeof value === "object" ? value as { title?: unknown } : {}
        return typeof output.title === "string" ? output.title : null
      },
    })

    expect(result).toBe("Codex title")
  })

  test("uses the Kanna app data root as the quick-response workspace", async () => {
    const previousProfile = process.env.KANNA_RUNTIME_PROFILE
    process.env.KANNA_RUNTIME_PROFILE = "dev"

    try {
      let claudeCwd = ""
      const adapter = new QuickResponseAdapter({
        readLlmProvider: async () => ({
          provider: "openai",
          apiKey: "",
          model: "",
          baseUrl: "",
          resolvedBaseUrl: "https://api.openai.com/v1",
          enabled: false,
          warning: null,
          filePathDisplay: "~/.kanna-dev/llm-provider.json",
        }),
        runClaudeStructured: async (args) => {
          claudeCwd = args.cwd
          return { title: "Claude title" }
        },
      })

      await adapter.generateStructured({
        cwd: "/tmp/project",
        task: "title generation",
        prompt: "Generate a title",
        schema: {
          type: "object",
          properties: {
            title: { type: "string" },
          },
          required: ["title"],
          additionalProperties: false,
        },
        parse: (value) => {
          const output = value && typeof value === "object" ? value as { title?: unknown } : {}
          return typeof output.title === "string" ? output.title : null
        },
      })

      expect(claudeCwd).toBe(getQuickResponseWorkspace(process.env))
      expect(claudeCwd.endsWith("/.kanna-dev")).toBe(true)
    } finally {
      if (previousProfile === undefined) {
        delete process.env.KANNA_RUNTIME_PROFILE
      } else {
        process.env.KANNA_RUNTIME_PROFILE = previousProfile
      }
    }
  })

  test("sends the Codex quick model and the schema as outputSchema for the Codex title fallback", async () => {
    const requests: Array<{ cwd: string; prompt: string; model?: string; outputSchema?: JsonObject }> = []
    const adapter = new QuickResponseAdapter({
      readLlmProvider: async () => ({
        provider: "openai",
        apiKey: "",
        model: "",
        baseUrl: "",
        resolvedBaseUrl: "https://api.openai.com/v1",
        enabled: false,
        warning: null,
        filePathDisplay: "~/.kanna/llm-provider.json",
      }),
      codexManager: {
        async generateStructured(args: { cwd: string; prompt: string; model?: string; outputSchema?: JsonObject }) {
          requests.push(args)
          return "{\"title\":\"Codex title\"}"
        },
      } as never,
      runClaudeStructured: async () => null,
    })

    const result = await adapter.generateStructured({
      cwd: "/tmp/project",
      task: "title generation",
      prompt: "Generate a title",
      schema: {
        type: "object",
        properties: {
          title: { type: "string" },
        },
        required: ["title"],
        additionalProperties: false,
      },
      parse: (value) => {
        const output = value && typeof value === "object" ? value as { title?: unknown } : {}
        return typeof output.title === "string" ? output.title : null
      },
    })

    expect(result).toBe("Codex title")
    expect(requests).toHaveLength(1)
    expect(requests[0]?.model).toBe(QUICK_RESPONSE_CODEX_MODEL)
    expect(requests[0]?.outputSchema).toEqual({
      type: "object",
      properties: {
        title: { type: "string" },
      },
      required: ["title"],
      additionalProperties: false,
    })
    expect(requests[0]?.prompt).toBe("Generate a title")
    expect(requests[0]?.prompt).not.toContain("Return JSON only that matches this schema")
  })

  test("falls through to Claude when the SDK is not configured", async () => {
    let openAICalls = 0
    const adapter = new QuickResponseAdapter({
      readLlmProvider: async () => ({
        provider: "openai",
        apiKey: "",
        model: "",
        baseUrl: "",
        resolvedBaseUrl: "https://api.openai.com/v1",
        enabled: false,
        warning: null,
        filePathDisplay: "~/.kanna/llm-provider.json",
      }),
      runOpenAIStructured: async () => {
        openAICalls += 1
        return { title: "SDK title" }
      },
      runClaudeStructured: async () => ({ title: "Claude title" }),
    })

    const result = await adapter.generateStructured({
      cwd: "/tmp/project",
      task: "title generation",
      prompt: "Generate a title",
      schema: {
        type: "object",
        properties: {
          title: { type: "string" },
        },
        required: ["title"],
        additionalProperties: false,
      },
      parse: (value) => {
        const output = value && typeof value === "object" ? value as { title?: unknown } : {}
        return typeof output.title === "string" ? output.title : null
      },
    })

    expect(result).toBe("Claude title")
    expect(openAICalls).toBe(0)
  })
})

describe("generateTitleForChat", () => {
  test("sanitizes generated titles", async () => {
    const title = await generateTitleForChat(
      "hello",
      "/tmp/project",
      new QuickResponseAdapter({
        readLlmProvider: async () => ({
          provider: "openai",
          apiKey: "",
          model: "",
          baseUrl: "",
          resolvedBaseUrl: "https://api.openai.com/v1",
          enabled: false,
          warning: null,
          filePathDisplay: "~/.kanna/llm-provider.json",
        }),
        runClaudeStructured: async () => ({ title: "   Example\nTitle   " }),
      })
    )

    expect(title).toBe("Example Title")
  })

  test("rejects invalid generated titles", async () => {
    const title = await generateTitleForChat(
      "hello",
      "/tmp/project",
      new QuickResponseAdapter({
        readLlmProvider: async () => ({
          provider: "openai",
          apiKey: "",
          model: "",
          baseUrl: "",
          resolvedBaseUrl: "https://api.openai.com/v1",
          enabled: false,
          warning: null,
          filePathDisplay: "~/.kanna/llm-provider.json",
        }),
        runClaudeStructured: async () => ({ title: "   " }),
        runCodexStructured: async () => ({ title: "New Chat" }),
      })
    )

    expect(title).toBe("hello")
  })

  test("falls back to the first 35 characters of the message with ellipsis", async () => {
    const title = await generateTitleForChat(
      "This message is definitely longer than thirty five characters",
      "/tmp/project",
      new QuickResponseAdapter({
        readLlmProvider: async () => ({
          provider: "openai",
          apiKey: "",
          model: "",
          baseUrl: "",
          resolvedBaseUrl: "https://api.openai.com/v1",
          enabled: false,
          warning: null,
          filePathDisplay: "~/.kanna/llm-provider.json",
        }),
        runClaudeStructured: async () => {
          throw new Error("Not authenticated")
        },
        runCodexStructured: async () => null,
      })
    )

    expect(title).toBe("This message is definitely longer t...")
  })

  test("returns fallback metadata when providers fail", async () => {
    const result = await generateTitleForChatDetailed(
      "hello there",
      "/tmp/project",
      new QuickResponseAdapter({
        readLlmProvider: async () => ({
          provider: "openai",
          apiKey: "",
          model: "",
          baseUrl: "",
          resolvedBaseUrl: "https://api.openai.com/v1",
          enabled: false,
          warning: null,
          filePathDisplay: "~/.kanna/llm-provider.json",
        }),
        runClaudeStructured: async () => {
          throw new Error("Not authenticated")
        },
        runCodexStructured: async () => {
          throw new Error("Codex unavailable")
        },
      })
    )

    expect(result).toEqual({
      title: "hello there",
      usedFallback: true,
      failureMessage: "claude failed conversation title generation: Not authenticated; codex failed conversation title generation: Codex unavailable",
    })
  })

  test("includes SDK failure details before Claude and Codex", async () => {
    const result = await generateTitleForChatDetailed(
      "hello there",
      "/tmp/project",
      new QuickResponseAdapter({
        readLlmProvider: async () => ({
          provider: "openai",
          apiKey: "test-key",
          model: "gpt-5-mini",
          baseUrl: "",
          resolvedBaseUrl: "https://api.openai.com/v1",
          enabled: true,
          warning: null,
          filePathDisplay: "~/.kanna/llm-provider.json",
        }),
        runOpenAIStructured: async () => {
          throw new Error("SDK unavailable")
        },
        runClaudeStructured: async () => {
          throw new Error("Not authenticated")
        },
        runCodexStructured: async () => {
          throw new Error("Codex unavailable")
        },
      })
    )

    expect(result.failureMessage).toBe(
      "openai failed conversation title generation: SDK unavailable; claude failed conversation title generation: Not authenticated; codex failed conversation title generation: Codex unavailable"
    )
  })
})

describe("fallbackTitleFromMessage", () => {
  test("normalizes whitespace", () => {
    expect(fallbackTitleFromMessage("  hello\n   world  ")).toBe("hello world")
  })

  test("returns null for blank input", () => {
    expect(fallbackTitleFromMessage("   \n  ")).toBeNull()
  })
})

describe("envWithoutParentClaudeCode", () => {
  test("strips parent Claude Code env vars that block nested SDK launches", () => {
    const result = envWithoutParentClaudeCode({
      PATH: "/usr/bin",
      HOME: "/home/test",
      CLAUDECODE: "1",
      CLAUDE_CODE_ENTRYPOINT: "cli",
      CLAUDE_CODE_EXECPATH: "/some/path",
      CLAUDE_CODE_SUBAGENT_MODEL: "sonnet",
      CLAUDE_AGENT_SDK_VERSION: "0.2.72",
      AI_AGENT: "claude-code/2.1.121/agent",
    })

    expect(result.PATH).toBe("/usr/bin")
    expect(result.HOME).toBe("/home/test")
    expect(result.CLAUDECODE).toBeUndefined()
    expect(result.CLAUDE_CODE_ENTRYPOINT).toBeUndefined()
    expect(result.CLAUDE_CODE_EXECPATH).toBeUndefined()
    expect(result.CLAUDE_CODE_SUBAGENT_MODEL).toBeUndefined()
    expect(result.CLAUDE_AGENT_SDK_VERSION).toBeUndefined()
    expect(result.AI_AGENT).toBeUndefined()
  })

  test("preserves auth-related env vars (ANTHROPIC_API_KEY, OAUTH token)", () => {
    const result = envWithoutParentClaudeCode({
      ANTHROPIC_API_KEY: "sk-ant-test",
      CLAUDE_CODE_OAUTH_TOKEN: "oat-test",
      CLAUDECODE: "1",
    })

    expect(result.ANTHROPIC_API_KEY).toBe("sk-ant-test")
    expect(result.CLAUDE_CODE_OAUTH_TOKEN).toBe("oat-test")
    expect(result.CLAUDECODE).toBeUndefined()
  })

  test("does not mutate the input env object", () => {
    const input = { CLAUDECODE: "1", PATH: "/usr/bin" }
    envWithoutParentClaudeCode(input)
    expect(input.CLAUDECODE).toBe("1")
  })
})

describe("runClaudeStructured pool guard", () => {
  test("refuses to spawn (returns null) when pool has tokens but none usable", async () => {
    const erroredToken: OAuthTokenEntry = {
      id: "a", label: "a", token: "sk-ant-bad",
      status: "error", limitedUntil: null,
      lastUsedAt: null, lastErrorAt: 0, lastErrorMessage: "401",
      addedAt: 0,
    }
    const pool = new OAuthTokenPool(() => [erroredToken], () => {}, () => 1000)
    const start = Date.now()
    const result = await runClaudeStructured(pool, {
      cwd: "/tmp",
      task: "test",
      prompt: "hi",
      schema: { type: "object", properties: { x: { type: "string" } }, required: ["x"], additionalProperties: false },
    })
    expect(result).toBe(null)
    expect(Date.now() - start).toBeLessThan(500)
  })
})

describe("runClaudeStructured executable", () => {
  test("a quick response runs the Claude executable set in CLAUDE_EXECUTABLE, never the bundled one", async () => {
    const dir = await mkdtemp(join(tmpdir(), "quick-response-executable-"))
    try {
      const record = join(dir, "ran.txt")
      const executable = join(dir, "claude")
      await writeFile(executable, `#!/bin/sh\necho ran >> "${record}"\nexit 1\n`, { mode: 0o755 })
      const result = await runClaudeStructured(null, {
        cwd: dir,
        task: "title",
        prompt: "hi",
        schema: { type: "object", properties: { x: { type: "string" } }, required: ["x"], additionalProperties: false },
      }, { PATH: process.env.PATH, HOME: dir, CLAUDE_EXECUTABLE: executable })
      expect(result).toBe(null)
      expect(await readFile(record, "utf8").catch(() => "")).toContain("ran")
    } finally {
      await rm(dir, { recursive: true, force: true })
    }
  })
})

describe("claudeStructuredOptions", () => {
  const schema = { type: "object" as const, properties: { title: { type: "string" } }, required: ["title"], additionalProperties: false }

  test("isolates the quick response from the user's MCP servers, hooks, CLAUDE.md and transcripts", () => {
    const options = claudeStructuredOptions({ cwd: "/data", schema, env: { PATH: "/usr/bin" } })

    expect(options.tools).toEqual([])
    expect(options.strictMcpConfig).toBe(true)
    expect(options.mcpServers).toEqual({})
    expect(options.persistSession).toBe(false)
    expect(options.settings).toEqual({ disableAllHooks: true, disableClaudeAiConnectors: true })
    expect(options.env?.CLAUDE_CODE_DISABLE_CLAUDE_MDS).toBe("1")
    expect(options.env?.ENABLE_CLAUDEAI_MCP_SERVERS).toBe("false")
    expect(options.settingSources).toBeUndefined()
  })

  test("keeps every env key it was given, including a pool credential", () => {
    const options = claudeStructuredOptions({
      cwd: "/data",
      schema,
      env: { PATH: "/usr/bin", CLAUDE_CODE_OAUTH_TOKEN: "oat-test", ANTHROPIC_BASE_URL: "https://pool.example" },
    })

    expect(options.env?.PATH).toBe("/usr/bin")
    expect(options.env?.CLAUDE_CODE_OAUTH_TOKEN).toBe("oat-test")
    expect(options.env?.ANTHROPIC_BASE_URL).toBe("https://pool.example")
  })

  test("asks the quick model for the schema in the data root", () => {
    const options = claudeStructuredOptions({ cwd: "/data", schema, env: {} })

    expect(options.cwd).toBe("/data")
    expect(options.model).toBe(QUICK_RESPONSE_CLAUDE_MODEL)
    expect(options.outputFormat).toEqual({ type: "json_schema", schema })
  })
})
