import type { ClaudeSessionHandle } from "#server/harness-types.ts"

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
    return {
      provider: "claude",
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
      closed: Promise.resolve(),
      sendPrompt: async () => promptSent(),
      setModel: async () => {},
      setPermissionMode: async () => {},
    }
  }
}
