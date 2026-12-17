import { type query, type Query, type SDKMessage, type SlashCommand } from "@anthropic-ai/claude-agent-sdk"
import { type ClaudeRawSdkMessage, isSdkToClaudeMessage } from "#server/claude-message-normalizer.ts"

export type ClaudeQuery = Pick<
  Query,
  "accountInfo" | "interrupt" | "close" | "setModel" | "setPermissionMode" | "applyFlagSettings" | "setMcpServers" | "supportedCommands" | "getContextUsage"
> & AsyncIterable<SDKMessage>

export type ClaudeQueryPort = (params: Parameters<typeof query>[0]) => ClaudeQuery

export class AsyncMessageQueue<T> implements AsyncIterable<T> {
  private readonly values: T[] = []
  private readonly waiters: Array<(result: IteratorResult<T, undefined>) => void> = []
  private closed = false

  push(value: T) {
    if (this.closed) {
      throw new Error("Cannot push to a closed queue")
    }

    const waiter = this.waiters.shift()
    if (waiter) {
      waiter({ done: false, value })
      return
    }

    this.values.push(value)
  }

  close() {
    if (this.closed) return
    this.closed = true
    while (this.waiters.length > 0) {
      const waiter = this.waiters.shift()
      waiter?.({ done: true, value: undefined })
    }
  }

  [Symbol.asyncIterator](): AsyncIterator<T, undefined> {
    return {
      next: async (): Promise<IteratorResult<T, undefined>> => {
        if (this.values.length > 0) {
          return { done: false, value: this.values.shift()! }
        }

        if (this.closed) {
          return { done: true, value: undefined }
        }

        return await new Promise<IteratorResult<T, undefined>>((resolve) => {
          this.waiters.push(resolve)
        })
      },
    }
  }
}

export async function* toClaudeMessageStream(
  q: AsyncIterable<SDKMessage>,
  onCommandsChanged?: (commands: SlashCommand[]) => void,
): AsyncGenerator<ClaudeRawSdkMessage> {
  for await (const m of q) {
    if (m.type === "system" && m.subtype === "commands_changed") onCommandsChanged?.(m.commands)
    if (isSdkToClaudeMessage(m)) yield m
  }
}
