import { describe, expect, test } from "vite-plus/test"
import { AGENT_PROVIDERS } from "#shared/core-types.ts"
import {
  getProviderCatalog,
  mergeCustomModels,
  PROVIDERS,
  providerExpandsSlashCommands,
  providerUsesSdkSession,
  resolvePreferredModel,
  withCodexModels,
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

  test("every provider has an answer", () => {
    for (const provider of AGENT_PROVIDERS) {
      expect(typeof providerExpandsSlashCommands(provider)).toBe("boolean")
    }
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

describe("withCodexModels", () => {
  const live = { models: [{ id: "gpt-6.3-astra", label: "GPT-6.3 Astra" }], defaultModel: "gpt-6.3-astra" }
  const codexOf = (providers: ReturnType<typeof withCodexModels>) => providers.find((entry) => entry.id === "codex")

  test("replaces the Codex models and default with the live app-server list", () => {
    const codex = codexOf(withCodexModels([...PROVIDERS], live, []))
    expect(codex?.models).toEqual(live.models)
    expect(codex?.defaultModel).toBe("gpt-6.3-astra")
  })

  test("leaves the static catalog alone when no live list is known", () => {
    expect(withCodexModels([...PROVIDERS], null, [])).toEqual([...PROVIDERS])
  })

  test("keeps custom Codex models from Settings on top, before or after the merge", () => {
    const custom: CustomModelEntry[] = [{ provider: "codex", id: "my-codex", label: "Mine", createdAt: 1, updatedAt: 1 }]
    const merged = mergeCustomModels(withCodexModels([...PROVIDERS], live, custom), custom)
    expect(codexOf(merged)?.models.map((m) => m.id)).toEqual(["my-codex"])
    expect(withCodexModels(merged, live, custom)).toEqual(merged)
  })
})

describe("resolvePreferredModel", () => {
  const live = { models: [{ id: "gpt-6.3-astra", label: "GPT-6.3 Astra" }, { id: "gpt-5.5", label: "GPT-5.5" }], defaultModel: "gpt-6.3-astra" }

  test("an empty Codex preference follows the default Codex reports in model/list", () => {
    expect(resolvePreferredModel("codex", "", withCodexModels([...PROVIDERS], live, []))).toBe("gpt-6.3-astra")
  })

  test("an empty Codex preference falls back to the static default when no live list is known", () => {
    expect(resolvePreferredModel("codex", "", [...PROVIDERS])).toBe("gpt-5.5")
    expect(resolvePreferredModel("codex", "")).toBe("gpt-5.5")
  })

  test("an explicit model is kept even when Codex defaults to another", () => {
    expect(resolvePreferredModel("codex", "gpt-5.5", withCodexModels([...PROVIDERS], live, []))).toBe("gpt-5.5")
  })
})
