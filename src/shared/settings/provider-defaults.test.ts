import { describe, expect, test } from "vite-plus/test"
import { AGENT_PROVIDERS } from "#shared/core-types.ts"
import {
  createDefaultProviderDefaults,
  normalizeClaudePreference,
  normalizeCodexPreference,
  normalizeDefaultProvider,
  normalizeProviderDefaults,
} from "#shared/settings/provider-defaults.ts"
import {
  DEFAULT_OPENROUTER_SDK_MODEL,
  RETIRED_OPENROUTER_DEFAULT_MODELS,
  type CustomModelEntry,
} from "#shared/provider-model-types.ts"

describe("normalizeDefaultProvider", () => {
  test("accepts every agent provider and last_used is the fallback", () => {
    for (const provider of AGENT_PROVIDERS) {
      expect(normalizeDefaultProvider(provider)).toBe(provider)
    }
    expect(normalizeDefaultProvider("gemini")).toBe("last_used")
    expect(normalizeDefaultProvider(undefined)).toBe("last_used")
  })
})

describe("normalizeProviderDefaults", () => {
  test("an absent value normalizes to the defaults", () => {
    expect(normalizeProviderDefaults(undefined)).toEqual(createDefaultProviderDefaults())
  })

  test("a stored retired OpenRouter default migrates to the current default", () => {
    expect(normalizeProviderDefaults({ openrouter: { model: "moonshotai/kimi-k2.5:nitro" } }).openrouter.model)
      .toBe(DEFAULT_OPENROUTER_SDK_MODEL)
  })

  test("a stored OpenRouter model that was never a Kanna default is kept", () => {
    expect(normalizeProviderDefaults({ openrouter: { model: "qwen/qwen3.7-plus" } }).openrouter.model)
      .toBe("qwen/qwen3.7-plus")
  })

  test("the current OpenRouter default is not a retired default", () => {
    expect(RETIRED_OPENROUTER_DEFAULT_MODELS).not.toContain(DEFAULT_OPENROUTER_SDK_MODEL)
  })

  test("the legacy effort field is used when modelOptions carries no valid effort", () => {
    expect(normalizeClaudePreference({ effort: "low", modelOptions: { reasoningEffort: "bogus" } }).modelOptions.reasoningEffort).toBe("low")
    expect(normalizeCodexPreference({ effort: "low" }).modelOptions.reasoningEffort).toBe("low")
  })

  test("Claude and Codex planMode is only true for a literal true", () => {
    expect(normalizeClaudePreference({ planMode: true }).planMode).toBe(true)
    expect(normalizeCodexPreference({ planMode: true }).planMode).toBe(true)
    const normalized = normalizeProviderDefaults(JSON.parse('{"claude":{"planMode":1},"codex":{"planMode":"yes"}}'))
    expect(normalized.claude.planMode).toBe(false)
    expect(normalized.codex.planMode).toBe(false)
  })

  test("a Codex preference with no model follows Codex's default, and an explicit model is kept", () => {
    expect(createDefaultProviderDefaults().codex.model).toBe("")
    expect(normalizeProviderDefaults(undefined).codex.model).toBe("")
    expect(normalizeProviderDefaults({ codex: {} }).codex.model).toBe("")
    expect(normalizeCodexPreference({ model: "" }).model).toBe("")
    expect(normalizeCodexPreference({ model: "gpt-5.5" }).model).toBe("gpt-5.5")
    expect(normalizeCodexPreference({ model: "gpt-5.3-codex" }).model).toBe("gpt-5.3-codex")
  })

  test("a Claude preference follows the account when it is unset or a bare alias, and keeps an explicit id", () => {
    expect(normalizeProviderDefaults(undefined).claude.model).toBe("")
    expect(normalizeClaudePreference({ model: "opus" }).model).toBe("opus")
    expect(normalizeClaudePreference({ model: "claude-opus-5-5" }).model).toBe("claude-opus-5-5")
    expect(normalizeClaudePreference({ model: "claude-opus-5-7" }).model).toBe("claude-opus-5-7")
  })

  test("a Claude preference for a built-in model the user deleted moves to a listed one", () => {
    const customModels: CustomModelEntry[] = [{ provider: "claude", id: "claude-opus-5-5", label: "Opus 5.5", createdAt: 1, updatedAt: 1 }]
    expect(normalizeClaudePreference({ model: "claude-opus-4-8" }, customModels).model).toBe("claude-opus-5-5")
  })

  test("a Codex preference with no model takes the first custom Codex model when the user lists their own", () => {
    const customModels: CustomModelEntry[] = [{ provider: "codex", id: "my-codex", label: "Mine", createdAt: 1, updatedAt: 1 }]
    expect(normalizeCodexPreference({}, customModels).model).toBe("my-codex")
  })

  test("provider defaults saved before Antigravity existed load with its defaults", () => {
    const stored = JSON.parse('{"claude":{"model":"claude-opus-5"},"codex":{"model":"gpt-5.5"}}')
    expect(normalizeProviderDefaults(stored).antigravity).toEqual(createDefaultProviderDefaults().antigravity)
  })

  test("an unknown Antigravity model or effort in settings.json falls back to the defaults", () => {
    const stored = JSON.parse('{"antigravity":{"model":"gemini-9","modelOptions":{"reasoningEffort":"xhigh"},"planMode":true}}')
    expect(normalizeProviderDefaults(stored).antigravity).toEqual({
      ...createDefaultProviderDefaults().antigravity,
      planMode: true,
    })
  })

  test("openrouter and custom coerce a truthy settings.json value with Boolean semantics", () => {
    const stored = JSON.parse('{"openrouter":{"planMode":1},"custom":{"planMode":"yes"}}')
    const normalized = normalizeProviderDefaults(stored)
    expect(normalized.openrouter.planMode).toBe(true)
    expect(normalized.custom.planMode).toBe(true)
  })
})
