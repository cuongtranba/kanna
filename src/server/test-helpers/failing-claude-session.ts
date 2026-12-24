import type { ClaudeSessionHandle } from "#server/harness-types.ts"
import { makeFakeHandle } from "#server/test-helpers/fake-claude-session.ts"

export function failingClaudeSession(message = "simulated rate limit"): () => Promise<ClaudeSessionHandle> {
  return async () => {
    let promptSent: () => void = () => {}
    const sent = new Promise<void>((resolve) => {
      promptSent = resolve
    })
    return makeFakeHandle({
      stream: {
        [Symbol.asyncIterator]: () => ({
          next: async () => {
            await sent
            throw new Error(message)
          },
        }),
      },
      close: () => promptSent(),
      sendPrompt: async () => {
        promptSent()
      },
    })
  }
}
