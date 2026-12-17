import { createLoopbackCallbackCatcher, type LoopbackCallbackCatcher } from "#server/mcp-oauth-callback.adapter.ts"
import type { ChatGptLoginOutcome } from "#shared/chatgpt/types.schema.ts"
import { renderChatGptCallbackPage } from "#server/chatgpt/chatgpt-callback-page.ts"
import { CHATGPT_CALLBACK_PATH, CHATGPT_LOGIN_WAIT_MS } from "#server/chatgpt/chatgpt-endpoints.ts"

export function createChatGptCallbackCatcher(
  complete: (callbackUrl: string) => Promise<ChatGptLoginOutcome>,
  waitMs = CHATGPT_LOGIN_WAIT_MS,
): LoopbackCallbackCatcher {
  return createLoopbackCallbackCatcher(
    complete,
    {
      path: CHATGPT_CALLBACK_PATH,
      reply: (outcome) => ({
        html: renderChatGptCallbackPage(outcome),
        ok: outcome.kind === "connected",
        stillWaiting: outcome.kind === "expired",
      }),
    },
    waitMs,
  )
}
