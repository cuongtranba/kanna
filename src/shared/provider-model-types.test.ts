import { describe, expect, test } from "vite-plus/test"
import { AGENT_PROVIDERS } from "#shared/core-types.ts"
import {
  getProviderCatalog,
  mergeCustomModels,
  PROVIDERS,
  providerExpandsSlashCommands,
  resolveClaudeContextWindowTokens,
  providerUsesSdkSession,
  resolvePreferredModel,
  NO_LIVE_MODELS,
  withLiveModels,
  type CustomModelEntry,
} from "#shared/provider-model-types.ts"

describe("providerExpandsSlashCommands", () => {
  test("claude and openrouter expand `/name` themselves — the SDK reads the catalog", () => {
    expect(providerExpandsSlashCommands("claude")).toBe(true)
    expect(providerExpandsSlashCommands("openrouter")).toBe(true)
  })

  test("codex does not, so Kanna expands for it", () => {
    expect(providerExpandsSlashCommands("codex")).toBe(false)
  })

  test("agrees with providerUsesSdkSession today", () => {
    for (const provider of AGENT_PROVIDERS) {
      expect(providerExpandsSlashCommands(provider)).toBe(providerUsesSdkSession(provider))
    }
  })
})

describe("model requirement hints", () => {
  test("the catalog, not the picker, records that GPT-5.5 needs a recent codex-cli", () => {
    const models = getProviderCatalog("codex").models
    expect(models.find((model) => model.id === "gpt-5.5")?.requirementHint).toBe("codex-cli >= 0.124")
    expect(models.find((model) => model.id === "gpt-5.4")?.requirementHint).toBeUndefined()
  })
})

describe("withLiveModels for Codex", () => {
  const live = { models: [{ id: "gpt-6.3-astra", label: "GPT-6.3 Astra" }], defaultModel: "gpt-6.3-astra" }
  const codexOf = (providers: ReturnType<typeof withLiveModels>) => providers.find((entry) => entry.id === "codex")

  test("replaces the Codex models and default with the live app-server list", () => {
    const codex = codexOf(withLiveModels([...PROVIDERS], { ...NO_LIVE_MODELS, codex: live }, []))
    expect(codex?.models).toEqual(live.models)
    expect(codex?.defaultModel).toBe("gpt-6.3-astra")
  })

  test("leaves the static catalog alone when no live list is known", () => {
    expect(withLiveModels([...PROVIDERS], NO_LIVE_MODELS, [])).toEqual([...PROVIDERS])
  })

  test("keeps custom Codex models from Settings on top, before or after the merge", () => {
    const custom: CustomModelEntry[] = [{ provider: "codex", id: "my-codex", label: "Mine", createdAt: 1, updatedAt: 1 }]
    const merged = mergeCustomModels(withLiveModels([...PROVIDERS], { ...NO_LIVE_MODELS, codex: live }, custom), custom)
    expect(codexOf(merged)?.models.map((m) => m.id)).toEqual(["my-codex"])
    expect(withLiveModels(merged, { ...NO_LIVE_MODELS, codex: live }, custom)).toEqual(merged)
  })
})

describe("withLiveModels for Claude", () => {
  const live = {
    models: [{ id: "claude-opus-5-6", label: "Opus 5.6", aliases: ["opus"] }, { id: "claude-opus-5-5", label: "Opus 5.5" }],
    defaultModel: "claude-opus-5-6",
  }
  const claudeOf = (providers: ReturnType<typeof withLiveModels>) => providers.find((entry) => entry.id === "claude")

  test("replaces the Claude models and default with the folded supportedModels() list and leaves Codex alone", () => {
    const providers = withLiveModels([...PROVIDERS], { ...NO_LIVE_MODELS, claude: live }, [])
    expect(claudeOf(providers)?.models).toEqual(live.models)
    expect(claudeOf(providers)?.defaultModel).toBe("claude-opus-5-6")
    expect(providers.find((entry) => entry.id === "codex")).toEqual(getProviderCatalog("codex"))
  })

  test("yields to custom Claude models from Settings", () => {
    const custom: CustomModelEntry[] = [{ provider: "claude", id: "claude-opus-5-5", label: "Mine", createdAt: 1, updatedAt: 1 }]
    expect(claudeOf(withLiveModels([...PROVIDERS], { ...NO_LIVE_MODELS, claude: live }, custom))).toEqual(getProviderCatalog("claude"))
  })
})

describe("resolvePreferredModel", () => {
  const live = { models: [{ id: "gpt-6.3-astra", label: "GPT-6.3 Astra" }, { id: "gpt-5.5", label: "GPT-5.5" }], defaultModel: "gpt-6.3-astra" }

  test("an empty Codex preference follows the default Codex reports in model/list", () => {
    expect(resolvePreferredModel("codex", "", withLiveModels([...PROVIDERS], { ...NO_LIVE_MODELS, codex: live }, []))).toBe("gpt-6.3-astra")
  })

  test("an empty Codex preference falls back to the static default when no live list is known", () => {
    expect(resolvePreferredModel("codex", "", [...PROVIDERS])).toBe("gpt-5.5")
    expect(resolvePreferredModel("codex", "")).toBe("gpt-5.5")
  })

  test("an explicit model is kept even when Codex defaults to another", () => {
    expect(resolvePreferredModel("codex", "gpt-5.5", withLiveModels([...PROVIDERS], { ...NO_LIVE_MODELS, codex: live }, []))).toBe("gpt-5.5")
  })
})

const CLAUDE_MODELS_WITH_A_NATIVE_1M_WINDOW = [
  "claude-fable-5-2",
  "claude-fable-5",
  "claude-opus-5-6",
  "claude-opus-5-5",
  "claude-opus-5",
  "claude-sonnet-5-6",
  "claude-sonnet-5-5",
  "claude-sonnet-5",
  "claude-opus-4-8",
  "claude-opus-4-7",
  "claude-haiku-5-5",
]

function claudeCatalogModel(id: string) {
  const model = PROVIDERS.find((provider) => provider.id === "claude")?.models.find((candidate) => candidate.id === id)
  if (!model) throw new Error(`no Claude catalog entry for ${id}`)
  return model
}

describe("Claude context windows", () => {
  test.each(CLAUDE_MODELS_WITH_A_NATIVE_1M_WINDOW)("%s offers no 200k window, since it runs 1M natively", (id) => {
    const optionIds = (claudeCatalogModel(id).contextWindowOptions ?? []).map((option) => option.id)
    expect(optionIds).not.toContain("200k")
  })

  test.each(CLAUDE_MODELS_WITH_A_NATIVE_1M_WINDOW)("%s resolves to a 1M window whatever window is picked", (id) => {
    expect(resolveClaudeContextWindowTokens(id, undefined)).toBe(1_000_000)
    expect(resolveClaudeContextWindowTokens(id, "200k")).toBe(1_000_000)
    expect(resolveClaudeContextWindowTokens(id, "1m")).toBe(1_000_000)
  })

  test("Sonnet 4.6 keeps a real toggle between its native 200k window and 1M", () => {
    expect((claudeCatalogModel("claude-sonnet-4-6").contextWindowOptions ?? []).map((option) => option.id))
      .toEqual(["200k", "1m"])
    expect(resolveClaudeContextWindowTokens("claude-sonnet-4-6", undefined)).toBe(200_000)
    expect(resolveClaudeContextWindowTokens("claude-sonnet-4-6", "200k")).toBe(200_000)
    expect(resolveClaudeContextWindowTokens("claude-sonnet-4-6", "1m")).toBe(1_000_000)
  })

  test("Haiku 4.5 and a brand-new custom model stay at 200k", () => {
    expect(claudeCatalogModel("claude-haiku-4-5-20251001").contextWindowOptions).toBeUndefined()
    expect(resolveClaudeContextWindowTokens("claude-haiku-4-5-20251001", "1m")).toBe(200_000)
    const customModels: CustomModelEntry[] = [
      { id: "claude-unheard-of", label: "Unheard Of", provider: "claude", createdAt: 0, updatedAt: 0 },
    ]
    expect(resolveClaudeContextWindowTokens("claude-unheard-of", undefined, customModels)).toBe(200_000)
  })

  test("an override of a built-in model keeps the built-in's native window", () => {
    const customModels: CustomModelEntry[] = [
      { id: "claude-opus-5-5", label: "Renamed Opus", provider: "claude", createdAt: 0, updatedAt: 0 },
    ]
    expect(resolveClaudeContextWindowTokens("claude-opus-5-5", "200k", customModels)).toBe(1_000_000)
  })
})
