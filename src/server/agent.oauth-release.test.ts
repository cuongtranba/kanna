import { describe, expect, test } from "vite-plus/test"
import { createOfflineCoordinator } from "#server/test-helpers/offline-coordinator.ts"
import { OAuthTokenPool } from "#server/oauth-pool/oauth-token-pool.ts"
import type { HarnessEvent } from "#server/harness-types.ts"
import type { OAuthTokenEntry } from "#shared/types.ts"
import { AsyncEventQueue } from "#server/test-helpers/async-event-queue.ts"
import { waitFor } from "#server/test-helpers/wait-for.ts"
import { createFakeStore } from "#server/test-helpers/fake-chat-store.ts"
import { makeFakeHandle } from "#server/test-helpers/fake-claude-session.ts"


function makeToken(id: string, overrides: Partial<OAuthTokenEntry> = {}): OAuthTokenEntry {
  return {
    id,
    label: id,
    token: `sk-ant-oat01-${id}`,
    status: "active",
    limitedUntil: null,
    lastUsedAt: null,
    lastErrorAt: null,
    lastErrorMessage: null,
    addedAt: 0,
    ...overrides,
  }
}

describe("OAuth pool reservation lifetime", () => {
  test("reservation released when turn finishes — another chat can claim the same token", async () => {
    let tokens: OAuthTokenEntry[] = [makeToken("a")]
    const pool = new OAuthTokenPool(
      () => tokens,
      (id, patch) => {
        tokens = tokens.map((t) => (t.id === id ? { ...t, ...patch } : t))
      },
    )

    const events = new AsyncEventQueue<HarnessEvent>()
    const store = createFakeStore()
    const coordinator = createOfflineCoordinator({
      store: store as never,
      onStateChange: () => {},
      startClaudeSession: async () => makeFakeHandle({
        stream: events,
        getAccountInfo: async () => null,
        sendPrompt: async () => {
          events.push({
            type: "transcript",
            entry: {
              _id: "result-1",
              createdAt: Date.now(),
              kind: "result",
              subtype: "success",
              isError: false,
              durationMs: 100,
              result: "",
            } as never,
          })
          events.close()
        },
      }),
      oauthPool: pool,
    })

    await coordinator.send({
      type: "chat.send",
      chatId: "chat-1",
      provider: "claude",
      content: "test",
      model: "claude-opus-4-7",
    })

    await waitFor(
      () => store.turnFinishedCount > 0,
      4000,
      "chat-1 turn finished",
    )

    await waitFor(
      () => pool.pickActive("chat-other")?.id === "a",
      4000,
      "reservation released after turn finished",
    )
  }, 10_000)

  test("rotation pin survives turn end — a concurrent chat cannot steal the rotated token", async () => {
    let tokens: OAuthTokenEntry[] = [makeToken("a"), makeToken("b")]
    const pool = new OAuthTokenPool(
      () => tokens,
      (id, patch) => {
        tokens = tokens.map((t) => (t.id === id ? { ...t, ...patch } : t))
      },
    )

    const capturedOauthTokens: Array<string | null> = []
    const resetSeconds = Math.floor((Date.now() + 60 * 60_000) / 1000)
    const store = createFakeStore()
    const coordinator = createOfflineCoordinator({
      store: store as never,
      onStateChange: () => {},
      startClaudeSession: async (args) => {
        capturedOauthTokens.push(args.oauthToken)
        const events = new AsyncEventQueue<HarnessEvent>()
        return makeFakeHandle({
          stream: events,
          getAccountInfo: async () => null,
          sendPrompt: async () => {
            events.push({
              type: "transcript",
              entry: {
                _id: "result-1",
                createdAt: Date.now(),
                kind: "result",
                subtype: "error",
                isError: true,
                durationMs: 100,
                result: `Claude AI usage limit reached|${resetSeconds}`,
              } as never,
            })
            events.close()
          },
        })
      },
      oauthPool: pool,
    })

    await coordinator.send({
      type: "chat.send",
      chatId: "chat-1",
      provider: "claude",
      content: "test",
      model: "claude-opus-4-7",
    })

    await waitFor(
      () => store.autoContinueEvents.some(
        (e) => e.kind === "auto_continue_accepted" && e.source === "token_rotation",
      ),
      4000,
      "token_rotation auto_continue emitted",
    )

    await coordinator.dispose()

    expect(capturedOauthTokens).toEqual(["sk-ant-oat01-a"])
    expect(pool.pickActive("chat-other")).toBeNull()
    expect(pool.pickActive("chat-1")?.id).toBe("b")
  }, 10_000)
})
