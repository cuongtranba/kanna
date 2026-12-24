import { describe, expect, test } from "vite-plus/test"
import { hangingClaudeSession } from "#server/test-helpers/hanging-claude-session.ts"
import { createOfflineCoordinator } from "#server/test-helpers/offline-coordinator.ts"
import { DEFAULT_AGENT_RUNTIME_CONFIG } from "#server/agent-runtime-config.ts"
import type { HarnessEvent } from "#server/harness-types.ts"
import type { LlmProviderSnapshot } from "#shared/types.ts"
import { AsyncEventQueue } from "#server/test-helpers/async-event-queue.ts"
import { waitFor } from "#server/test-helpers/wait-for.ts"
import { createFakeStore } from "#server/test-helpers/fake-chat-store.ts"
import { makeFakeHandle } from "#server/test-helpers/fake-claude-session.ts"


function openrouterSnapshot(): LlmProviderSnapshot {
  return {
    provider: "openrouter",
    apiKey: "sk-or-v1-abcdef1234567890",
    model: "moonshotai/kimi-k2.5:nitro",
    baseUrl: "",
    resolvedBaseUrl: "https://openrouter.ai/api",
    enabled: true,
    warning: null,
    filePathDisplay: "~/.kanna/llm-provider.json",
  }
}

describe("AgentCoordinator OpenRouter first-entry watchdog", () => {
  test(
    "fails closed when the OpenRouter stream emits session_token then no entry",
    async () => {
      const events = new AsyncEventQueue<HarnessEvent>()
      const store = createFakeStore()
      let closeCalled = 0
      const coordinator = createOfflineCoordinator({
        store: store as never,
        onStateChange: () => {},
        readLlmProvider: async () => openrouterSnapshot(),
        runtimeConfig: { ...DEFAULT_AGENT_RUNTIME_CONFIG, endpointFirstEntryTimeoutMs: 200 },
        startClaudeSession: async () => {
          return makeFakeHandle({
            stream: events,
            getAccountInfo: async () => null,
            close: () => {
              closeCalled += 1
              events.close()
            },
            sendPrompt: async () => {
              events.push({ type: "session_token", sessionToken: "sess-silent" })
            },
          })
        },
      } as never)

      await coordinator.send({
        type: "chat.send",
        chatId: "chat-1",
        provider: "openrouter" as never,
        content: "tell me about this project",
        model: "qwen/qwen3.7-plus",
      })

      await waitFor(() => store.turnFailedCount > 0, 4000, "turn failed via watchdog")

      expect(store.turnFailedCount).toBeGreaterThan(0)
      expect(closeCalled).toBeGreaterThan(0)
      const errorResult = store.messages.find(
        (m) => m.kind === "result" && (m as { isError?: boolean }).isError === true,
      )
      expect(errorResult).toBeDefined()
      expect((errorResult as { result?: string }).result).toContain("OpenRouter produced no response")
    },
    10_000,
  )

  test(
    "does not fail the turn when the OpenRouter stream emits an entry in time",
    async () => {
      const events = new AsyncEventQueue<HarnessEvent>()
      const store = createFakeStore()
      const coordinator = createOfflineCoordinator({
        store: store as never,
        onStateChange: () => {},
        readLlmProvider: async () => openrouterSnapshot(),
        runtimeConfig: { ...DEFAULT_AGENT_RUNTIME_CONFIG, endpointFirstEntryTimeoutMs: 200 },
        startClaudeSession: async () => {
          events.push({
            type: "transcript",
            entry: {
              _id: "result-1",
              createdAt: Date.now(),
              kind: "result",
              subtype: "success",
              isError: false,
              durationMs: 0,
              result: "done",
            } as never,
          })
          return makeFakeHandle({
            stream: events,
            getAccountInfo: async () => null,
            close: () => events.close(),
          })
        },
      } as never)

      await coordinator.send({
        type: "chat.send",
        chatId: "chat-1",
        provider: "openrouter" as never,
        content: "hi",
        model: "moonshotai/kimi-k2.5:nitro",
      })

      const stalledStore = createFakeStore()
      const stalled = createOfflineCoordinator({
        store: stalledStore as never,
        onStateChange: () => {},
        readLlmProvider: async () => openrouterSnapshot(),
        runtimeConfig: { ...DEFAULT_AGENT_RUNTIME_CONFIG, endpointFirstEntryTimeoutMs: 200 },
        startClaudeSession: hangingClaudeSession(),
      })
      await stalled.send({
        type: "chat.send",
        chatId: "chat-1",
        provider: "openrouter" as never,
        content: "hi",
        model: "moonshotai/kimi-k2.5:nitro",
      })
      await waitFor(() => stalledStore.turnFailedCount > 0, 4000, "a later stalled turn to fail")

      expect(store.turnFailedCount).toBe(0)
      const errorResult = store.messages.find(
        (m) => m.kind === "result" && (m as { isError?: boolean }).isError === true,
      )
      expect(errorResult).toBeUndefined()
    },
    10_000,
  )
})

describe("AgentCoordinator OpenRouter SDK-session prompt delivery", () => {
  test(
    "delivers the user prompt to the SDK session for openrouter (regression: prompt-delivery gate)",
    async () => {
      const events = new AsyncEventQueue<HarnessEvent>()
      const store = createFakeStore()
      const sentPrompts: string[] = []
      const coordinator = createOfflineCoordinator({
        store: store as never,
        onStateChange: () => {},
        readLlmProvider: async () => openrouterSnapshot(),
        runtimeConfig: { ...DEFAULT_AGENT_RUNTIME_CONFIG, endpointFirstEntryTimeoutMs: 5000 },
        startClaudeSession: async () => {
          return makeFakeHandle({
            stream: events,
            getAccountInfo: async () => null,
            close: () => events.close(),
            sendPrompt: async (content: string) => {
              sentPrompts.push(content)
              events.push({
                type: "transcript",
                entry: {
                  _id: "result-1",
                  createdAt: Date.now(),
                  kind: "result",
                  subtype: "success",
                  isError: false,
                  durationMs: 0,
                  result: "ok",
                } as never,
              })
            },
          })
        },
      } as never)

      await coordinator.send({
        type: "chat.send",
        chatId: "chat-1",
        provider: "openrouter" as never,
        content: "hello openrouter",
        model: "moonshotai/kimi-k2.5:nitro",
      })

      await waitFor(
        () => sentPrompts.some((p) => p.includes("hello openrouter")),
        4000,
        "openrouter prompt delivered to the SDK session",
      )

      expect(sentPrompts.some((p) => p.includes("hello openrouter"))).toBe(true)
      expect(store.turnFailedCount).toBe(0)
    },
    10_000,
  )
})
