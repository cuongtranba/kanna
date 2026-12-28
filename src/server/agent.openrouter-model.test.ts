import { describe, expect, test } from "vite-plus/test"
import { createOfflineCoordinator } from "#server/test-helpers/offline-coordinator.ts"
import type { HarnessEvent } from "#server/harness-types.ts"
import type { LlmProviderSnapshot } from "#shared/types.ts"
import { AsyncEventQueue } from "#server/test-helpers/async-event-queue.ts"
import { waitFor } from "#server/test-helpers/wait-for.ts"
import { createFakeStore } from "#server/test-helpers/fake-chat-store.ts"
import { makeFakeHandle } from "#server/test-helpers/fake-claude-session.ts"
import { DEFAULT_OPENROUTER_SDK_MODEL } from "#shared/provider-model-types.ts"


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

function pushResult(events: AsyncEventQueue<HarnessEvent>) {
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
}

describe("AgentCoordinator OpenRouter model resolution", () => {
  test(
    "spawns the client-selected OpenRouter model, not the catalog default",
    async () => {
      let spawnedModel = ""
      const events = new AsyncEventQueue<HarnessEvent>()
      const store = createFakeStore()
      const coordinator = createOfflineCoordinator({
        store: store as never,
        onStateChange: () => {},
        readLlmProvider: async () => openrouterSnapshot(),
        startClaudeSession: async (args: { model: string }) => {
          spawnedModel = args.model
          return makeFakeHandle({
            stream: events,
            getAccountInfo: async () => null,
            sendPrompt: async () => pushResult(events),
          })
        },
      })

      await coordinator.send({
        type: "chat.send",
        chatId: "chat-1",
        provider: "openrouter" as never,
        content: "test",
        model: "qwen/qwen3.7-plus",
      })

      await waitFor(() => spawnedModel !== "", 4000, "session spawned")

      expect(spawnedModel).toBe("qwen/qwen3.7-plus")
      expect(spawnedModel).not.toBe("moonshotai/kimi-k2.5:nitro")
    },
    10_000,
  )

  test(
    "falls back to the OpenRouter default when no model is selected",
    async () => {
      let spawnedModel = ""
      const events = new AsyncEventQueue<HarnessEvent>()
      const store = createFakeStore()
      const coordinator = createOfflineCoordinator({
        store: store as never,
        onStateChange: () => {},
        readLlmProvider: async () => openrouterSnapshot(),
        startClaudeSession: async (args: { model: string }) => {
          spawnedModel = args.model
          return makeFakeHandle({
            stream: events,
            getAccountInfo: async () => null,
            sendPrompt: async () => pushResult(events),
          })
        },
      })

      await coordinator.send({
        type: "chat.send",
        chatId: "chat-1",
        provider: "openrouter" as never,
        content: "test",
        model: "   ",
      })

      await waitFor(() => spawnedModel !== "", 4000, "session spawned")

      expect(spawnedModel).toBe(DEFAULT_OPENROUTER_SDK_MODEL)
    },
    10_000,
  )
})
