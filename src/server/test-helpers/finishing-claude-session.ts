import { timestamped } from "#shared/transcript-entry.ts"
import type { ClaudeSessionHandle, HarnessEvent } from "#server/harness-types.ts"
import { AsyncEventQueue } from "#server/test-helpers/async-event-queue.ts"

export function finishingClaudeSession(): () => Promise<ClaudeSessionHandle> {
  return async () => {
    const events = new AsyncEventQueue<HarnessEvent>()
    return {
      provider: "claude",
      stream: events,
      interrupt: async () => {},
      close: () => events.close(),
      closed: Promise.resolve(),
      sendPrompt: async () => {
        events.push({
          type: "transcript",
          entry: timestamped({ kind: "result", subtype: "success", isError: false, durationMs: 1, result: "" }),
        })
        events.close()
      },
      setModel: async () => {},
      setPermissionMode: async () => {},
    }
  }
}
