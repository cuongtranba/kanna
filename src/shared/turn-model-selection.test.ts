import { describe, expect, test } from "vite-plus/test"
import { createDefaultProviderDefaults } from "#shared/settings/provider-defaults.ts"
import { providerDefaultSelection } from "#shared/turn-model-selection.ts"

describe("providerDefaultSelection", () => {
  test("a Codex default that follows Codex leaves the model to the server and keeps its options", () => {
    const preferences = createDefaultProviderDefaults()
    expect(providerDefaultSelection("codex", preferences)).toEqual({
      modelOptions: { codex: preferences.codex.modelOptions },
    })
  })

  test("an explicit Codex default model is selected with its options", () => {
    const preferences = createDefaultProviderDefaults()
    const codex = { ...preferences.codex, model: "gpt-5.5" }
    expect(providerDefaultSelection("codex", { ...preferences, codex })).toEqual({
      model: "gpt-5.5",
      modelOptions: { codex: codex.modelOptions },
    })
  })
})
