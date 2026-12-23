import { describe, expect, test } from "vite-plus/test"
import { act, createElement } from "react"
import { createRoot } from "react-dom/client"
import { renderToStaticMarkup } from "react-dom/server"
import "#client/lib/testing/setupHappyDom.ts"
import { PROVIDERS, resolvePreferredModel } from "#shared/types.ts"
import { ChatTabScopedStore } from "#client/stores/chatTabScopedStore.ts"
import { NEW_CHAT_COMPOSER_ID, useChatPreferencesStore } from "#client/stores/chatPreferencesStore.ts"
import { FULL_ACCESS_HARNESS } from "#shared/harness-profile.ts"
import { renderClientMarkup } from "#client/lib/testing/renderClientMarkup.tsx"
import { createAgentMentionRegex } from "#shared/mention-pattern.ts"
import {
  ChatInput,
  isStopAffordance,
} from "#client/components/chat-ui/ChatInput.tsx"


describe("ChatInput", () => {
  function renderInput(canCancel: boolean, chatId?: string): string {
    const child = createElement(ChatInput, {
      onSubmit: async () => undefined,
      disabled: false,
      canCancel,
      chatId,
      activeProvider: null,
      availableProviders: PROVIDERS,
    })
    return renderToStaticMarkup(
      createElement(ChatTabScopedStore.Provider, { init: undefined as void, children: child }),
    )
  }

  test("renders the attachment trigger as a button with a sibling hidden file input", () => {
    const html = renderInput(false)
    expect(html).toContain('aria-label="Add attachment"')
    expect(html).toContain('type="file"')
    expect(html).toContain('class="sr-only"')
    expect(html).not.toContain("absolute inset-0 cursor-pointer opacity-0")
  })

  test("renders the Lexical contenteditable editor (not a textarea)", () => {
    const html = renderInput(false)
    expect(html).toContain("contentEditable")
    expect(html).toContain('aria-label="Chat input"')
    expect(html).toContain('role="textbox"')
  })

  test("renders the new-work placeholder when no chat is open", () => {
    const html = renderInput(false)
    expect(html).toContain("What would you like to work on?")
    expect(html).toContain('aria-placeholder="What would you like to work on?"')
    expect(html).not.toContain("Ask a follow-up or give feedback…")
    expect(html).not.toContain("Edit last message")
  })

  test("renders the follow-up placeholder inside an open chat", () => {
    const html = renderInput(false, "chat-placeholder")
    expect(html).toContain('aria-placeholder="Ask a follow-up or give feedback…"')
    expect(html).not.toContain("What would you like to work on?")
    expect(html).not.toContain("Edit last message")
  })

  test("renders send button with correct aria-label when canCancel=false", () => {
    const html = renderInput(false)
    expect(html).toContain('aria-label="Send message"')
  })

  test("renders stop button with correct aria-label when canCancel=true", () => {
    const html = renderInput(true)
    expect(html).toContain('aria-label="Stop"')
  })

  test("shows the previous-message hint and restores it with ArrowUp", async () => {
    const container = document.createElement("div")
    document.body.appendChild(container)
    const root = createRoot(container)

    try {
      await act(async () => {
        root.render(
          createElement(
            ChatTabScopedStore.Provider,
            {
              init: undefined as void,
              children: createElement(ChatInput, {
                onSubmit: async () => undefined,
                disabled: false,
                canCancel: false,
                activeProvider: null,
                availableProviders: PROVIDERS,
                previousPrompt: "Restore the previous prompt",
              }),
            },
          ),
        )
      })

      const editor = container.querySelector('[role="textbox"]') as HTMLDivElement
      expect(container.textContent).toContain("Edit last message")

      const event = new KeyboardEvent("keydown", {
        bubbles: true,
        cancelable: true,
        key: "ArrowUp",
      })
      await act(async () => {
        editor.dispatchEvent(event)
      })

      expect(event.defaultPrevented).toBe(true)
      expect(editor.textContent).toBe("Restore the previous prompt")
      expect(container.textContent).not.toContain("Edit last message")
    } finally {
      await act(async () => {
        root.unmount()
      })
      container.remove()
    }
  })

  test("a provider re-picked away from the chat's runtime provider keeps that provider's model", async () => {
    const chatId = "chat-ran-on-codex"
    const store = useChatPreferencesStore.getState()
    store.initializeComposerForChat(chatId, { providerHint: "codex" })
    store.resetChatComposerFromProvider(chatId, "claude")
    const claudeModel = store.providerDefaults.claude.model
    const codexModel = resolvePreferredModel("codex", store.providerDefaults.codex.model)
    const labelOf = (provider: "claude" | "codex", id: string) =>
      PROVIDERS.find((entry) => entry.id === provider)?.models.find((model) => model.id === id)?.label ?? id

    const rendered = await renderClientMarkup(
      createElement(ChatTabScopedStore.Provider, {
        init: undefined as void,
        children: createElement(ChatInput, {
          onSubmit: async () => undefined,
          disabled: false,
          canCancel: false,
          chatId,
          activeProvider: "codex",
          availableProviders: PROVIDERS,
        }),
      }),
    )
    try {
      expect(rendered.html).toContain(labelOf("claude", claudeModel))
      expect(rendered.html).not.toContain(labelOf("codex", codexModel))
    } finally {
      await rendered.cleanup()
      useChatPreferencesStore.setState(useChatPreferencesStore.getInitialState())
    }
  })

  const labelOf = (id: string) =>
    PROVIDERS.find((entry) => entry.id === "claude")?.models.find((model) => model.id === id)?.label ?? id

  async function renderHomeComposer(projectModel: string) {
    const harness = { ...FULL_ACCESS_HARNESS, defaults: { claude: { model: projectModel } } }
    return renderClientMarkup(
      createElement(ChatTabScopedStore.Provider, {
        init: undefined as void,
        children: createElement(ChatInput, {
          onSubmit: async () => undefined,
          disabled: false,
          canCancel: false,
          projectId: "project-1",
          harness,
          activeProvider: null,
          availableProviders: PROVIDERS,
        }),
      }),
    )
  }

  function otherClaudeModel(than: string): string {
    const model = PROVIDERS.find((entry) => entry.id === "claude")?.models.find((entry) => entry.id !== than)
    if (!model) throw new Error("catalog needs two Claude models")
    return model.id
  }

  test("a new chat in a project with harness defaults starts on the project's model when the composer was left untouched", async () => {
    const projectModel = otherClaudeModel(useChatPreferencesStore.getState().providerDefaults.claude.model)

    const rendered = await renderHomeComposer(projectModel)
    try {
      expect(rendered.html).toContain(labelOf(projectModel))
    } finally {
      await rendered.cleanup()
      useChatPreferencesStore.setState(useChatPreferencesStore.getInitialState())
    }
  })

  test("a new chat in a project with harness defaults keeps the model the user picked in the composer over the project's", async () => {
    const store = useChatPreferencesStore.getState()
    const defaultModel = store.providerDefaults.claude.model
    const projectModel = otherClaudeModel(defaultModel)
    store.initializeComposerForChat(NEW_CHAT_COMPOSER_ID, {})
    store.setChatComposerModel(NEW_CHAT_COMPOSER_ID, defaultModel)

    const rendered = await renderHomeComposer(projectModel)
    try {
      expect(rendered.html).toContain(labelOf(defaultModel))
      expect(rendered.html).not.toContain(labelOf(projectModel))
    } finally {
      await rendered.cleanup()
      useChatPreferencesStore.setState(useChatPreferencesStore.getInitialState())
    }
  })
})


describe("isStopAffordance", () => {
  test("is Stop only while a turn is cancellable and the composer is empty", () => {
    expect(isStopAffordance(true, false)).toBe(true)
  })

  test("is Send when text is staged, even mid-turn", () => {
    expect(isStopAffordance(true, true)).toBe(false)
  })

  test("is Send when no turn is cancellable", () => {
    expect(isStopAffordance(false, false)).toBe(false)
    expect(isStopAffordance(false, true)).toBe(false)
  })
})



describe("agent mention pattern composer compatibility", () => {
  test("plain text contains no agent mentions", () => {
    const matches = Array.from("hello world".matchAll(createAgentMentionRegex()))
    expect(matches).toHaveLength(0)
  })

  test("@agent/<name> in text matches the shared pattern", () => {
    const matches = Array.from(
      "hi @agent/alpha please review".matchAll(createAgentMentionRegex()),
    )
    expect(matches).toHaveLength(1)
    expect(matches[0]?.[2]).toBe("alpha")
  })

  test("multiple @agent/<name> mentions all detected", () => {
    const matches = Array.from("@agent/alpha @agent/beta".matchAll(createAgentMentionRegex()))
    expect(matches.map((m) => m[2])).toEqual(["alpha", "beta"])
  })

  test("@agent/<name> without leading whitespace at start of string matches", () => {
    const matches = Array.from("@agent/alpha".matchAll(createAgentMentionRegex()))
    expect(matches).toHaveLength(1)
  })

  test("@agent/<name> inline mid-word does NOT match (server gate parity)", () => {
    const matches = Array.from("foo@agent/alpha".matchAll(createAgentMentionRegex()))
    expect(matches).toHaveLength(0)
  })
})
