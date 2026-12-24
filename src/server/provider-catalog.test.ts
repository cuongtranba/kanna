import { describe, expect, test } from "vite-plus/test"
import {
  codexServiceTierFromModelOptions,
  normalizeAntigravityModelOptions,
  normalizeClaudeModelOptions,
  normalizeCodexModelOptions,
  normalizeServerModel,
  isClaudeSdkProvider,
  openrouterAuthReady,
  claudeAuthReady,
  getServerProviderCatalog,
  SERVER_PROVIDERS,
  type ClaudeAuthPoolProbe,
} from "#server/provider-catalog.ts"
import { resolveClaudeApiModelId, PROVIDERS } from "#shared/types.ts"
import { log } from "#shared/log.ts"
import type { LlmProviderSnapshot, CustomModelEntry } from "#shared/types.ts"
import type { ModelInfo } from "@anthropic-ai/claude-agent-sdk"
import { claudeModelCatalogOf } from "#server/claude-models.ts"

const LIVE_CLAUDE_ROWS: ModelInfo[] = [
  { value: "default", resolvedModel: "claude-opus-5-6", displayName: "Default (recommended)", description: "Use the default model (currently Opus 5.6)" },
  { value: "opus", resolvedModel: "claude-opus-5-6", displayName: "Opus", description: "Opus 5.6 · For complex work and everyday tasks" },
  { value: "fable", resolvedModel: "claude-fable-5-2", displayName: "Fable", description: "Fable 5.2 · For your toughest challenges" },
  { value: "sonnet", resolvedModel: "claude-sonnet-5-6", displayName: "Sonnet", description: "Sonnet 5.6 · Most efficient for simpler tasks" },
  { value: "haiku", resolvedModel: "claude-haiku-5-5", displayName: "Haiku", description: "Haiku 5.5 · Fastest for quick answers" },
  { value: "claude-opus-5-7", resolvedModel: "claude-opus-5-7", displayName: "Opus 5.7", description: "Opus 5.7 · Research preview" },
]

describe("provider catalog normalization", () => {
  test("maps legacy Claude effort into shared model options", () => {
    expect(normalizeClaudeModelOptions("claude-opus-4-7", undefined, "max")).toEqual({
      reasoningEffort: "max",
      contextWindow: "200k",
    })
  })

  test("normalizes Claude context window only for supported models", () => {
    expect(normalizeClaudeModelOptions("claude-sonnet-4-6", {
      claude: {
        reasoningEffort: "medium",
        contextWindow: "1m",
      },
    })).toEqual({
      reasoningEffort: "medium",
      contextWindow: "1m",
    })

    expect(normalizeClaudeModelOptions("claude-haiku-4-5-20251001", {
      claude: {
        reasoningEffort: "medium",
        contextWindow: "1m",
      },
    })).toEqual({
      reasoningEffort: "medium",
      contextWindow: "200k",
    })
  })

  test("a hand-added override does not strip the built-in's 1m option", () => {
    const handAdded: CustomModelEntry = {
      id: "claude-opus-5",
      label: "Opus 5",
      provider: "claude",
      createdAt: 1_784_949_650_837,
      updatedAt: 1_784_949_650_837,
    }

    expect(normalizeClaudeModelOptions(
      "claude-opus-5",
      { claude: { reasoningEffort: "high", contextWindow: "1m" } },
      undefined,
      [handAdded],
    )).toEqual({ reasoningEffort: "high", contextWindow: "1m" })

    expect(resolveClaudeApiModelId(
      "claude-opus-5",
      normalizeClaudeModelOptions(
        "claude-opus-5",
        { claude: { reasoningEffort: "high", contextWindow: "1m" } },
        undefined,
        [handAdded],
      ).contextWindow,
    )).toBe("claude-opus-5[1m]")
  })

  test("a model with no context-window options anywhere still pins to 200k, and says so", () => {
    const warnings: unknown[][] = []
    const original = log.warn
    log.warn = (...args: never[]) => { warnings.push(args) }
    try {
      expect(normalizeClaudeModelOptions(
        "claude-haiku-4-5-20251001",
        { claude: { reasoningEffort: "medium", contextWindow: "1m" } },
      ).contextWindow).toBe("200k")
    } finally {
      log.warn = original
    }
    expect(warnings).toHaveLength(1)
    expect(warnings[0]?.[1]).toMatchObject({
      model: "claude-haiku-4-5-20251001",
      requested: "1m",
      resolved: "200k",
    })
  })

  test("an honoured context window logs nothing", () => {
    const warnings: unknown[][] = []
    const original = log.warn
    log.warn = (...args: never[]) => { warnings.push(args) }
    try {
      normalizeClaudeModelOptions("claude-opus-5", { claude: { reasoningEffort: "high", contextWindow: "1m" } })
      normalizeClaudeModelOptions("claude-opus-5", undefined, "high")
    } finally {
      log.warn = original
    }
    expect(warnings).toEqual([])
  })

  test("Antigravity effort falls back to medium when the requested effort is unknown", () => {
    expect(normalizeAntigravityModelOptions(undefined)).toEqual({ reasoningEffort: "medium" })
    expect(normalizeAntigravityModelOptions({ antigravity: { reasoningEffort: "high" } })).toEqual({ reasoningEffort: "high" })
    expect(normalizeAntigravityModelOptions(undefined, "low")).toEqual({ reasoningEffort: "low" })
    expect(normalizeAntigravityModelOptions(undefined, "xhigh")).toEqual({ reasoningEffort: "medium" })
  })

  test("normalizes Codex model options and fast mode defaults", () => {
    expect(normalizeCodexModelOptions(undefined)).toEqual({
      reasoningEffort: "high",
      fastMode: false,
    })

    const normalized = normalizeCodexModelOptions({
      codex: {
        reasoningEffort: "xhigh",
        fastMode: true,
      },
    })

    expect(normalized).toEqual({
      reasoningEffort: "xhigh",
      fastMode: true,
    })
    expect(codexServiceTierFromModelOptions(normalized)).toBe("fast")
  })

  test("normalizes server model ids through the shared alias catalog", () => {
    expect(normalizeServerModel("codex")).toBe("gpt-5.5")
    expect(normalizeServerModel("claude", "opus")).toBe("claude-opus-5-5")
    expect(normalizeServerModel("codex", "gpt-5-codex")).toBe("gpt-5.3-codex")
  })

  test("runs a requested Claude 5.6 model instead of silently falling back to Sonnet 5.5", () => {
    expect(normalizeServerModel("claude", "claude-opus-5-6")).toBe("claude-opus-5-6")
    expect(normalizeServerModel("claude", "claude-sonnet-5-6")).toBe("claude-sonnet-5-6")
    expect(normalizeServerModel("claude", "sonnet-5-6")).toBe("claude-sonnet-5-6")
  })

  test("keeps a Codex id from the cached live list that the static catalog lacks", () => {
    const live = {
      models: [{ id: "gpt-6.3-astra", label: "GPT-6.3 Astra" }, { id: "gpt-5.6-sol", label: "GPT-5.6 Sol" }],
      defaultModel: "gpt-6.3-astra",
    }
    expect(normalizeServerModel("codex", "gpt-5.6-sol", [], { claude: null, codex: live })).toBe("gpt-5.6-sol")
    expect(normalizeServerModel("codex", undefined, [], { claude: null, codex: live })).toBe("gpt-6.3-astra")
    expect(normalizeServerModel("codex", "gpt-4.1-retired", [], { claude: null, codex: live })).toBe("gpt-6.3-astra")
  })

  test("passes an unlisted Codex id through to app-server when no live list is cached", () => {
    expect(normalizeServerModel("codex", "gpt-6.3-astra")).toBe("gpt-6.3-astra")
    expect(normalizeServerModel("codex", "  ")).toBe("gpt-5.5")
    expect(normalizeServerModel("codex", "gpt-5-codex")).toBe("gpt-5.3-codex")
  })

  test("lets custom Codex models from Settings win over the live list", () => {
    const live = { models: [{ id: "gpt-6.3-astra", label: "GPT-6.3 Astra" }], defaultModel: "gpt-6.3-astra" }
    const custom: CustomModelEntry[] = [{ provider: "codex", id: "my-codex", label: "Mine", createdAt: 1, updatedAt: 1 }]
    expect(normalizeServerModel("codex", "my-codex", custom, { claude: null, codex: live })).toBe("my-codex")
  })

  test("resolves a bare Claude alias, the default and a newer id through the live supportedModels() list", () => {
    const live = { claude: claudeModelCatalogOf([LIVE_CLAUDE_ROWS]), codex: null }
    expect(normalizeServerModel("claude", "opus", [], live)).toBe("claude-opus-5-6")
    expect(normalizeServerModel("claude", "sonnet", [], live)).toBe("claude-sonnet-5-6")
    expect(normalizeServerModel("claude", "claude-opus-5-5", [], live)).toBe("claude-opus-5-5")
    expect(normalizeServerModel("claude", "claude-opus-5-7", [], live)).toBe("claude-opus-5-7")
    expect(normalizeServerModel("claude", undefined, [], live)).toBe("claude-opus-5-6")
    expect(normalizeServerModel("claude", "claude-retired-1", [], live)).toBe("claude-opus-5-6")
  })

  test("keeps the static Claude aliases and default when no live list is cached", () => {
    expect(normalizeServerModel("claude", "opus")).toBe("claude-opus-5-5")
    expect(normalizeServerModel("claude", "sonnet")).toBe("claude-sonnet-5-5")
    expect(normalizeServerModel("claude", undefined)).toBe("claude-sonnet-5-5")
    expect(normalizeServerModel("claude", "claude-opus-5-7")).toBe("claude-sonnet-5-5")
  })

  test("lets custom Claude models from Settings win over the live list", () => {
    const custom: CustomModelEntry[] = [{ provider: "claude", id: "claude-opus-5-5", label: "Pinned", aliases: ["opus"], createdAt: 1, updatedAt: 1 }]
    const live = { claude: claudeModelCatalogOf([LIVE_CLAUDE_ROWS]), codex: null }
    expect(normalizeServerModel("claude", "opus", custom, live)).toBe("claude-opus-5-5")
  })

  test("resolves Claude API model ids for 1m context window", () => {
    expect(resolveClaudeApiModelId("claude-opus-4-7", "1m")).toBe("claude-opus-4-7[1m]")
    expect(resolveClaudeApiModelId("claude-sonnet-4-6", "200k")).toBe("claude-sonnet-4-6")
  })
})

describe("isClaudeSdkProvider", () => {
  test("claude and openrouter use the Claude SDK path; codex does not", () => {
    expect(isClaudeSdkProvider("claude")).toBe(true)
    expect(isClaudeSdkProvider("openrouter")).toBe(true)
    expect(isClaudeSdkProvider("codex")).toBe(false)
  })
  test("openrouter server catalog entry exists", () => {
    expect(getServerProviderCatalog("openrouter").id).toBe("openrouter")
  })
})

describe("openrouterAuthReady", () => {
  const base = { provider: "openrouter", apiKey: "sk-or-x", enabled: true } as unknown as LlmProviderSnapshot
  test("true when openrouter snapshot enabled with a key", () => {
    expect(openrouterAuthReady(base)).toBe(true)
  })
  test("false when disabled", () => {
    expect(openrouterAuthReady({ ...base, enabled: false } as LlmProviderSnapshot)).toBe(false)
  })
  test("false when key empty", () => {
    expect(openrouterAuthReady({ ...base, apiKey: "" } as LlmProviderSnapshot)).toBe(false)
  })
  test("false when provider is not openrouter", () => {
    expect(openrouterAuthReady({ ...base, provider: "openai" } as LlmProviderSnapshot)).toBe(false)
  })
})

describe("claudeAuthReady", () => {
  const pool = (hasAny: boolean, usable: boolean): ClaudeAuthPoolProbe => ({
    hasAnyToken: () => hasAny,
    hasUsable: () => usable,
  })

  test("true when no pool is configured at all — local CLI credentials", () => {
    expect(claudeAuthReady(null, "chat-1")).toBe(true)
    expect(claudeAuthReady(undefined, "chat-1")).toBe(true)
  })

  test("true when the pool exists but holds no tokens — local CLI credentials", () => {
    expect(claudeAuthReady(pool(false, false), "chat-1")).toBe(true)
  })

  test("true when the pool has a token usable by this chat", () => {
    expect(claudeAuthReady(pool(true, true), "chat-1")).toBe(true)
  })

  test("false only when tokens exist but none are usable — real exhaustion", () => {
    expect(claudeAuthReady(pool(true, false), "chat-1")).toBe(false)
  })

  test("scopes usability to the caller's reservation identity", () => {
    const seen: (string | undefined)[] = []
    claudeAuthReady({ hasAnyToken: () => true, hasUsable: (r) => (seen.push(r), true) }, "chat-42")
    expect(seen).toEqual(["chat-42"])
  })
})

test("SERVER_PROVIDERS mirrors PROVIDERS (no duplicate codex source)", () => {
  expect(SERVER_PROVIDERS.map((p) => p.id)).toEqual(PROVIDERS.map((p) => p.id))
  const codex = SERVER_PROVIDERS.find((p) => p.id === "codex")!
  expect(codex.models.map((m) => m.id)).toEqual(PROVIDERS.find((p) => p.id === "codex")!.models.map((m) => m.id))
})

test("normalizeServerModel accepts a known custom model id", () => {
  const custom: CustomModelEntry[] = [
    { id: "claude-experimental", label: "Exp", provider: "claude", createdAt: 1, updatedAt: 1 },
  ]
  expect(normalizeServerModel("claude", "claude-experimental", custom)).toBe("claude-experimental")
})

test("normalizeServerModel falls back to default for unknown id", () => {
  expect(normalizeServerModel("claude", "nope", [])).toBe(PROVIDERS.find((p) => p.id === "claude")!.defaultModel)
})
