import type { ClaudeSessionHandle } from "#server/harness-types.ts"
import { makeFakeHandle } from "#server/test-helpers/fake-claude-session.ts"

export function hangingClaudeSession(): () => Promise<ClaudeSessionHandle> {
  return async () => {
    let promptSent: () => void = () => {}
    const sent = new Promise<void>((resolve) => {
      promptSent = resolve
    })
    let release: () => void = () => {}
    const ended = new Promise<void>((resolve) => {
      release = resolve
    })
    return makeFakeHandle({
      stream: {
        [Symbol.asyncIterator]: () => ({
          next: async () => {
            await sent
            await ended
            return { done: true, value: undefined }
          },
        }),
      },
      interrupt: async () => release(),
      close: () => {
        promptSent()
        release()
      },
      sendPrompt: async () => promptSent(),
    })
  }
}
