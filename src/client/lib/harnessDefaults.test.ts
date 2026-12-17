import { describe, expect, test } from "vite-plus/test"
import { FULL_ACCESS_HARNESS } from "#shared/harness-profile.ts"
import type { ComposerState } from "#client/stores/chatPreferencesStore.ts"
import { composerWithHarnessDefaults } from "#client/lib/harnessDefaults.ts"

const CLAUDE_COMPOSER: ComposerState = {
  provider: "claude",
  model: "claude-opus-5",
  modelOptions: { reasoningEffort: "high", contextWindow: "1m" },
  planMode: true,
}

describe("project defaults for a new chat's composer", () => {
  test("a new chat starts on the project's model and effort, keeping the choices the project does not set", () => {
    const harness = { ...FULL_ACCESS_HARNESS, defaults: { claude: { model: "claude-sonnet-5-5", effort: "low" } } }

    expect(composerWithHarnessDefaults(CLAUDE_COMPOSER, harness)).toEqual({
      provider: "claude",
      model: "claude-sonnet-5-5",
      modelOptions: { reasoningEffort: "low", contextWindow: "1m" },
      planMode: true,
    })
  })

  test("a project with no default for the provider in use leaves the composer alone", () => {
    const harness = { ...FULL_ACCESS_HARNESS, defaults: { codex: { model: "gpt-5.4" } } }

    expect(composerWithHarnessDefaults(CLAUDE_COMPOSER, harness)).toEqual(CLAUDE_COMPOSER)
  })
})
