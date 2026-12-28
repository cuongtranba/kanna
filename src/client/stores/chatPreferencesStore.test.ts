import { afterEach, describe, expect, test } from "vite-plus/test"
import {
  NEW_CHAT_COMPOSER_ID,
  useChatPreferencesStore,
} from "#client/stores/chatPreferencesStore.ts"
import { useAppSettingsStore } from "#client/stores/appSettingsStore.ts"
import { useLiveModelsStore } from "#client/stores/liveModelsStore.ts"
import type { AppSettingsSnapshot, CustomModelEntry } from "#shared/types.ts"

const INITIAL_STATE = useChatPreferencesStore.getInitialState()
const APP_SETTINGS_INITIAL_STATE = useAppSettingsStore.getInitialState()
const LIVE_MODELS_INITIAL_STATE = useLiveModelsStore.getInitialState()
const LIVE_CODEX_CATALOG = {
  models: [{ id: "gpt-6.3-astra", label: "GPT-6.3 Astra" }, { id: "gpt-5.5", label: "GPT-5.5" }],
  defaultModel: "gpt-6.3-astra",
}

afterEach(() => {
  useChatPreferencesStore.setState(INITIAL_STATE)
  useAppSettingsStore.setState(APP_SETTINGS_INITIAL_STATE)
  useLiveModelsStore.setState(LIVE_MODELS_INITIAL_STATE)
})

function seedCustomModels(entries: CustomModelEntry[]) {
  useAppSettingsStore.setState({
    ...APP_SETTINGS_INITIAL_STATE,
    settings: { customModels: entries } as unknown as AppSettingsSnapshot,
    hydrationStatus: "ready",
  })
}

describe("chat preference store", () => {
  test("starts with a Codex default that follows Codex's own default model", () => {
    expect(INITIAL_STATE.providerDefaults.codex).toEqual({
      model: "",
      modelOptions: { reasoningEffort: "high", fastMode: false },
      planMode: false,
    })
  })

  test("editing provider defaults does not change existing chat state", () => {
    useChatPreferencesStore.getState().setComposerState("chat-a", {
      provider: "codex",
      model: "gpt-5.3-codex",
      modelOptions: { reasoningEffort: "minimal", fastMode: true },
      planMode: true,
    })

    useChatPreferencesStore.getState().setProviderDefaultModel("codex", "gpt-5.3-codex-spark")
    useChatPreferencesStore.getState().setProviderDefaultModelOptions("codex", {
      reasoningEffort: "low",
      fastMode: false,
    })
    useChatPreferencesStore.getState().setProviderDefaultPlanMode("codex", false)

    expect(useChatPreferencesStore.getState().getComposerState("chat-a")).toEqual({
      provider: "codex",
      model: "gpt-5.3-codex",
      modelOptions: { reasoningEffort: "minimal", fastMode: true },
      planMode: true,
    })
  })

  test("restores isolated composer state by chat id", () => {
    const store = useChatPreferencesStore.getState()

    store.setComposerState("chat-a", {
      provider: "claude",
      model: "claude-sonnet-4-6",
      modelOptions: { reasoningEffort: "low", contextWindow: "1m" },
      planMode: false,
    })
    store.setComposerState("chat-b", {
      provider: "codex",
      model: "gpt-5.3-codex",
      modelOptions: { reasoningEffort: "minimal", fastMode: true },
      planMode: true,
    })
    store.setChatComposerPlanMode("chat-a", true)

    expect(store.getComposerState("chat-a")).toEqual({
      provider: "claude",
      model: "claude-sonnet-4-6",
      modelOptions: { reasoningEffort: "low", contextWindow: "1m" },
      planMode: true,
    })
    expect(store.getComposerState("chat-b")).toEqual({
      provider: "codex",
      model: "gpt-5.3-codex",
      modelOptions: { reasoningEffort: "minimal", fastMode: true },
      planMode: true,
    })
  })

  test("setChatComposerModel preserves a user-defined Claude custom model id", () => {
    seedCustomModels([{
      id: "sonnet-5",
      label: "Sonnet 5",
      provider: "claude",
      createdAt: 1,
      updatedAt: 1,
    }])
    const store = useChatPreferencesStore.getState()

    store.setComposerState("chat-a", {
      provider: "claude",
      model: "claude-opus-4-7",
      modelOptions: { reasoningEffort: "high", contextWindow: "200k" },
      planMode: false,
    })
    store.setChatComposerModel("chat-a", "sonnet-5")

    expect(store.getComposerState("chat-a")).toEqual({
      provider: "claude",
      model: "sonnet-5",
      modelOptions: { reasoningEffort: "high", contextWindow: "200k" },
      planMode: false,
    })
  })

  test("switching Claude chat model clears unsupported context window values", () => {
    const store = useChatPreferencesStore.getState()

    store.setComposerState("chat-a", {
      provider: "claude",
      model: "claude-opus-4-7",
      modelOptions: { reasoningEffort: "high", contextWindow: "1m" },
      planMode: false,
    })
    store.setChatComposerModel("chat-a", "haiku-4-5")

    expect(store.getComposerState("chat-a")).toEqual({
      provider: "claude",
      model: "claude-haiku-4-5-20251001",
      modelOptions: { reasoningEffort: "high", contextWindow: "200k" },
      planMode: false,
    })
  })

  test("resetChatComposerFromProvider copies provider defaults into the target chat", () => {
    useChatPreferencesStore.setState({
      ...INITIAL_STATE,
      providerDefaults: {
        ...INITIAL_STATE.providerDefaults,
        codex: {
          model: "gpt-5.3-codex",
          modelOptions: { reasoningEffort: "minimal", fastMode: true },
          planMode: true,
        },
      },
    })

    useChatPreferencesStore.getState().resetChatComposerFromProvider("chat-a", "codex")

    expect(useChatPreferencesStore.getState().getComposerState("chat-a")).toEqual({
      provider: "codex",
      model: "gpt-5.3-codex",
      modelOptions: { reasoningEffort: "minimal", fastMode: true },
      planMode: true,
    })
  })

  test("initializeComposerForChat uses explicit provider defaults for new chats", () => {
    useChatPreferencesStore.setState({
      ...INITIAL_STATE,
      defaultProvider: "codex",
      providerDefaults: {
        ...INITIAL_STATE.providerDefaults,
        codex: {
          model: "gpt-5.3-codex-spark",
          modelOptions: { reasoningEffort: "minimal", fastMode: true },
          planMode: true,
        },
      },
    })

    useChatPreferencesStore.getState().initializeComposerForChat("chat-a")

    expect(useChatPreferencesStore.getState().getComposerState("chat-a")).toEqual({
      provider: "codex",
      model: "gpt-5.3-codex-spark",
      modelOptions: { reasoningEffort: "minimal", fastMode: true },
      planMode: true,
    })
  })

  test("initializeComposerForChat respects providerHint over defaults and source state", () => {
    useChatPreferencesStore.setState({
      ...INITIAL_STATE,
      defaultProvider: "last_used",
      providerDefaults: {
        ...INITIAL_STATE.providerDefaults,
        codex: {
          model: "gpt-5.3-codex",
          modelOptions: { reasoningEffort: "low", fastMode: false },
          planMode: false,
        },
      },
      chatStates: {
        [NEW_CHAT_COMPOSER_ID]: {
          provider: "claude",
          model: "claude-opus-4-7",
          modelOptions: { reasoningEffort: "max", contextWindow: "1m" },
          planMode: false,
        },
      },
    })

    const sourceState = useChatPreferencesStore.getState().getComposerState(NEW_CHAT_COMPOSER_ID)
    useChatPreferencesStore.getState().initializeComposerForChat("chat-restored", {
      sourceState,
      providerHint: "codex",
    })

    expect(useChatPreferencesStore.getState().getComposerState("chat-restored")).toEqual({
      provider: "codex",
      model: "gpt-5.3-codex",
      modelOptions: { reasoningEffort: "low", fastMode: false },
      planMode: false,
    })
  })

  test("initializeComposerForChat ignores providerHint when chat already initialized", () => {
    useChatPreferencesStore.setState({
      ...INITIAL_STATE,
      chatStates: {
        "chat-existing": {
          provider: "claude",
          model: "claude-opus-4-7",
          modelOptions: { reasoningEffort: "max", contextWindow: "1m" },
          planMode: false,
        },
      },
    })

    useChatPreferencesStore.getState().initializeComposerForChat("chat-existing", {
      providerHint: "codex",
    })

    expect(useChatPreferencesStore.getState().getComposerState("chat-existing").provider).toBe("claude")
  })

  test("applyServerDefaults drops the stale new-chat composer when provider defaults change", () => {
    useChatPreferencesStore.setState({
      ...INITIAL_STATE,
      defaultProvider: "claude",
      chatStates: {
        "chat-a": {
          provider: "codex",
          model: "gpt-5.3-codex",
          modelOptions: { reasoningEffort: "minimal", fastMode: true },
          planMode: true,
        },
        [NEW_CHAT_COMPOSER_ID]: {
          provider: "claude",
          model: "claude-opus-4-7",
          modelOptions: { reasoningEffort: "high", contextWindow: "200k" },
          planMode: false,
        },
      },
    })

    useChatPreferencesStore.getState().applyServerDefaults("claude", {
      claude: {
        model: "claude-sonnet-4-6",
        modelOptions: { reasoningEffort: "low", contextWindow: "1m" },
        planMode: true,
      },
      codex: { ...INITIAL_STATE.providerDefaults.codex },
      antigravity: { ...INITIAL_STATE.providerDefaults.antigravity },
      openrouter: { ...INITIAL_STATE.providerDefaults.openrouter },
      custom: { ...INITIAL_STATE.providerDefaults.custom },
    })

    expect(useChatPreferencesStore.getState().getComposerState(NEW_CHAT_COMPOSER_ID)).toEqual({
      provider: "claude",
      model: "claude-sonnet-4-6",
      modelOptions: { reasoningEffort: "low", contextWindow: "1m" },
      planMode: true,
    })
    expect(useChatPreferencesStore.getState().getComposerState("chat-a")).toEqual({
      provider: "codex",
      model: "gpt-5.3-codex",
      modelOptions: { reasoningEffort: "minimal", fastMode: true },
      planMode: true,
    })
  })

  test("applyServerDefaults drops the stale new-chat composer when default provider changes", () => {
    useChatPreferencesStore.setState({
      ...INITIAL_STATE,
      defaultProvider: "claude",
      chatStates: {
        [NEW_CHAT_COMPOSER_ID]: {
          provider: "claude",
          model: "claude-opus-4-7",
          modelOptions: { reasoningEffort: "high", contextWindow: "200k" },
          planMode: false,
        },
      },
    })

    useChatPreferencesStore.getState().applyServerDefaults("codex", {
      ...INITIAL_STATE.providerDefaults,
    })

    expect(useChatPreferencesStore.getState().getComposerState(NEW_CHAT_COMPOSER_ID)).toEqual({
      provider: "codex",
      model: "gpt-5.5",
      modelOptions: { ...INITIAL_STATE.providerDefaults.codex.modelOptions },
      planMode: INITIAL_STATE.providerDefaults.codex.planMode,
    })
  })

  test("applyServerDefaults preserves the new-chat composer when defaults are unchanged", () => {
    useChatPreferencesStore.setState({
      ...INITIAL_STATE,
      defaultProvider: "last_used",
      chatStates: {
        [NEW_CHAT_COMPOSER_ID]: {
          provider: "codex",
          model: "gpt-5.3-codex",
          modelOptions: { reasoningEffort: "low", fastMode: false },
          planMode: true,
        },
      },
    })

    useChatPreferencesStore.getState().applyServerDefaults("last_used", {
      ...INITIAL_STATE.providerDefaults,
    })

    expect(useChatPreferencesStore.getState().getComposerState(NEW_CHAT_COMPOSER_ID)).toEqual({
      provider: "codex",
      model: "gpt-5.3-codex",
      modelOptions: { reasoningEffort: "low", fastMode: false },
      planMode: true,
    })
  })

  test("new chat composer prefers server provider defaults when last_used", () => {
    useChatPreferencesStore.setState({
      ...INITIAL_STATE,
      defaultProvider: "last_used",
      chatStates: {},
      providerDefaults: {
        ...INITIAL_STATE.providerDefaults,
        claude: {
          model: "claude-opus-4-7",
          modelOptions: { reasoningEffort: "high", contextWindow: "1m" },
          planMode: false,
        },
      },
    })

    expect(useChatPreferencesStore.getState().getComposerState(NEW_CHAT_COMPOSER_ID)).toEqual({
      provider: "claude",
      model: "claude-opus-4-7",
      modelOptions: { reasoningEffort: "high", contextWindow: "1m" },
      planMode: false,
    })
  })

  test("initializeComposerForChat with last_used copies the provided source state", () => {
    useChatPreferencesStore.setState({
      ...INITIAL_STATE,
      defaultProvider: "last_used",
      chatStates: {
        [NEW_CHAT_COMPOSER_ID]: {
          provider: "codex",
          model: "gpt-5.3-codex",
          modelOptions: { reasoningEffort: "low", fastMode: false },
          planMode: true,
        },
      },
    })

    const sourceState = useChatPreferencesStore.getState().getComposerState(NEW_CHAT_COMPOSER_ID)
    useChatPreferencesStore.getState().initializeComposerForChat("chat-a", { sourceState })

    expect(useChatPreferencesStore.getState().getComposerState("chat-a")).toEqual({
      provider: "codex",
      model: "gpt-5.3-codex",
      modelOptions: { reasoningEffort: "low", fastMode: false },
      planMode: true,
    })
  })
})

describe("initializeComposerForChat — provider sync (issue #65)", () => {
  test("initializing without a providerHint syncs provider when runtime resolves later", () => {
    const store = useChatPreferencesStore.getState()

    store.initializeComposerForChat("chat-codex", { providerHint: null })
    expect(store.getComposerState("chat-codex").provider).toBe("claude")

    store.initializeComposerForChat("chat-codex", { providerHint: "codex" })
    expect(store.getComposerState("chat-codex").provider).toBe("codex")
  })

  test("initializing with a providerHint from the start uses the correct provider and does not mark for sync", () => {
    const store = useChatPreferencesStore.getState()

    store.initializeComposerForChat("chat-codex", { providerHint: "codex" })
    expect(store.getComposerState("chat-codex").provider).toBe("codex")

    store.initializeComposerForChat("chat-codex", { providerHint: "claude" })
    expect(store.getComposerState("chat-codex").provider).toBe("codex")
  })

  test("planMode is preserved during provider sync", () => {
    useChatPreferencesStore.setState({
      ...INITIAL_STATE,
      providerDefaults: {
        ...INITIAL_STATE.providerDefaults,
        codex: { ...INITIAL_STATE.providerDefaults.codex, planMode: false },
      },
    })
    const store = useChatPreferencesStore.getState()

    store.initializeComposerForChat("chat-x", { providerHint: null })
    store.setChatComposerPlanMode("chat-x", true)

    store.initializeComposerForChat("chat-x", { providerHint: "codex" })

    const state = store.getComposerState("chat-x")
    expect(state.provider).toBe("codex")
    expect(state.planMode).toBe(true)
  })

  test("explicit provider change via resetChatComposerFromProvider prevents later sync override", () => {
    const store = useChatPreferencesStore.getState()

    store.initializeComposerForChat("chat-x", { providerHint: null })
    expect(store.getComposerState("chat-x").provider).toBe("claude")

    store.resetChatComposerFromProvider("chat-x", "codex")
    expect(store.getComposerState("chat-x").provider).toBe("codex")

    store.resetChatComposerFromProvider("chat-x", "claude")
    expect(store.getComposerState("chat-x").provider).toBe("claude")

    store.initializeComposerForChat("chat-x", { providerHint: "codex" })
    expect(store.getComposerState("chat-x").provider).toBe("claude")
  })

  test("provider sync keeps the chat's own model when the runtime provider already matches", () => {
    const store = useChatPreferencesStore.getState()

    store.initializeComposerForChat("chat-sonnet", { providerHint: null })
    store.setChatComposerModel("chat-sonnet", "claude-sonnet-4-6")

    store.initializeComposerForChat("chat-sonnet", { providerHint: "claude" })

    expect(store.getComposerState("chat-sonnet").model).toBe("claude-sonnet-4-6")
  })

  test("sync is independent per chat — syncing one does not affect another", () => {
    const store = useChatPreferencesStore.getState()

    store.initializeComposerForChat("chat-a", { providerHint: null })
    store.initializeComposerForChat("chat-b", { providerHint: null })

    store.initializeComposerForChat("chat-a", { providerHint: "codex" })

    expect(store.getComposerState("chat-a").provider).toBe("codex")
    expect(store.getComposerState("chat-b").provider).toBe("claude")

    store.initializeComposerForChat("chat-b", { providerHint: "codex" })
    expect(store.getComposerState("chat-b").provider).toBe("codex")
  })
  test("a custom endpoint composer keeps the chosen model instead of falling back to codex", () => {
    const store = useChatPreferencesStore.getState()

    store.initializeComposerForChat("chat-custom", { providerHint: "custom" })
    store.setChatComposerModel("chat-custom", "glm/glm-5.3")
    store.setChatComposerModelOptions("chat-custom", { reasoningEffort: "max" })
    store.setChatComposerPlanMode("chat-custom", true)

    expect(store.getComposerState("chat-custom")).toEqual({
      provider: "custom",
      model: "glm/glm-5.3",
      modelOptions: {},
      planMode: true,
    })
  })

  test("custom provider defaults are saved per provider and used by new custom composers", () => {
    const store = useChatPreferencesStore.getState()

    store.setProviderDefaultModel("custom", "qwen/qwen3.7-plus")
    store.setChatComposerProvider("chat-new", "custom")

    expect(useChatPreferencesStore.getState().getComposerState("chat-new")).toEqual({
      provider: "custom",
      model: "qwen/qwen3.7-plus",
      modelOptions: {},
      planMode: false,
    })
    expect(useChatPreferencesStore.getState().providerDefaults.codex.model).toBe(
      INITIAL_STATE.providerDefaults.codex.model,
    )
  })
})

describe("a chat whose model was chosen elsewhere", () => {
  const model = () => useChatPreferencesStore.getState().getComposerState("chat-a").model

  test("a model picked but not sent yet survives updates until the chat runs on it, then the chat is followed again", () => {
    const store = useChatPreferencesStore.getState()
    store.followChatModel("chat-a", { provider: "claude", model: "claude-opus-5-5" })
    store.setChatComposerModel("chat-a", "claude-sonnet-4-6")

    store.followChatModel("chat-a", { provider: "claude", model: "claude-opus-5-5" })
    expect(model()).toBe("claude-sonnet-4-6")

    const sent = store.getComposerState("chat-a")
    if (sent.provider !== "claude") throw new Error("expected a Claude composer")
    store.followChatModel("chat-a", { provider: "claude", model: sent.model, modelOptions: { claude: sent.modelOptions } })
    store.followChatModel("chat-a", { provider: "claude", model: "claude-opus-5-5" })
    expect(model()).toBe("claude-opus-5-5")
  })

  test("following a chat onto another provider keeps the composer's plan mode", () => {
    const store = useChatPreferencesStore.getState()
    store.initializeComposerForChat("chat-a", { providerHint: "claude" })
    store.setChatComposerPlanMode("chat-a", true)

    store.followChatModel("chat-a", { provider: "codex", model: "gpt-5.4", modelOptions: { codex: { reasoningEffort: "low", fastMode: true } } })

    expect(store.getComposerState("chat-a")).toEqual({
      provider: "codex",
      model: "gpt-5.4",
      modelOptions: { reasoningEffort: "low", fastMode: true },
      planMode: true,
    })
  })
})

describe("a new Claude composer under a Claude default that follows the account", () => {
  const LIVE_CLAUDE_CATALOG = {
    models: [{ id: "claude-opus-5-6", label: "Opus 5.6", aliases: ["opus"] }, { id: "claude-opus-5-7", label: "Opus 5.7" }],
    defaultModel: "claude-opus-5-6",
  }
  const newChatModel = () => useChatPreferencesStore.getState().getComposerState(NEW_CHAT_COMPOSER_ID).model

  test("starts on the account's default, and on Opus 5.5 until that is known", () => {
    expect(newChatModel()).toBe("claude-opus-5-5")
    useLiveModelsStore.getState().setCatalog("claude", LIVE_CLAUDE_CATALOG)
    expect(newChatModel()).toBe("claude-opus-5-6")
  })

  test("a stored opus preference starts on the account's Opus, and an explicit id on itself", () => {
    useLiveModelsStore.getState().setCatalog("claude", LIVE_CLAUDE_CATALOG)
    useChatPreferencesStore.getState().setProviderDefaultModel("claude", "opus")
    expect(newChatModel()).toBe("claude-opus-5-6")
    useChatPreferencesStore.getState().setProviderDefaultModel("claude", "claude-opus-5-5")
    expect(newChatModel()).toBe("claude-opus-5-5")
  })

  test("picking a model only the account's list knows keeps that model", () => {
    useLiveModelsStore.getState().setCatalog("claude", LIVE_CLAUDE_CATALOG)
    useChatPreferencesStore.getState().setChatComposerModel("chat-a", "claude-opus-5-7")
    expect(useChatPreferencesStore.getState().getComposerState("chat-a").model).toBe("claude-opus-5-7")
  })
})

describe("a new Codex composer under a Codex default that follows Codex", () => {
  test("starts on the default the live model/list reports", () => {
    useLiveModelsStore.getState().setCatalog("codex", LIVE_CODEX_CATALOG)
    useChatPreferencesStore.getState().setDefaultProvider("codex")

    expect(useChatPreferencesStore.getState().getComposerState(NEW_CHAT_COMPOSER_ID).model).toBe("gpt-6.3-astra")
  })

  test("starts on the static Codex default when no live catalog is known", () => {
    useChatPreferencesStore.getState().setDefaultProvider("codex")

    expect(useChatPreferencesStore.getState().getComposerState(NEW_CHAT_COMPOSER_ID).model).toBe("gpt-5.5")
  })

  test("keeps an explicit Codex default even when Codex reports another", () => {
    useLiveModelsStore.getState().setCatalog("codex", LIVE_CODEX_CATALOG)
    useChatPreferencesStore.getState().setDefaultProvider("codex")
    useChatPreferencesStore.getState().setProviderDefaultModel("codex", "gpt-5.5")

    expect(useChatPreferencesStore.getState().getComposerState(NEW_CHAT_COMPOSER_ID).model).toBe("gpt-5.5")
  })

  test("switching a chat to Codex starts it on the live default", () => {
    useLiveModelsStore.getState().setCatalog("codex", LIVE_CODEX_CATALOG)
    useChatPreferencesStore.getState().resetChatComposerFromProvider("chat-a", "codex")

    expect(useChatPreferencesStore.getState().getComposerState("chat-a").model).toBe("gpt-6.3-astra")
  })
})
