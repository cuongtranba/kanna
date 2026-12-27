import { toError } from "#shared/errors.ts"
import { log } from "#shared/log.ts"
import type { McpServerConfig } from "#shared/mcp-types.ts"
import { mcpServerKey } from "#server/genui/dataset-ports.ts"
import { terminateQuietly, type SessionTerminator } from "#server/mcp-validator.ts"

export interface McpPoolTiming {
  callTimeoutMs: number
  idleCloseMs: number
}

export const DEFAULT_MCP_POOL_TIMING: McpPoolTiming = { callTimeoutMs: 20_000, idleCloseMs: 60_000 }

export interface McpPoolOpening<T> {
  handshake: Promise<T>
  terminator: SessionTerminator | null
  close(): Promise<void>
}

export interface McpClientPool<T> {
  use<R>(server: McpServerConfig, run: (value: T) => Promise<R>): Promise<R>
  closeAll(): void
}

interface Connected<T> {
  value: T
  opening: McpPoolOpening<T>
  idleTimer: ReturnType<typeof setTimeout> | null
}

export function createMcpClientPool<T>(
  name: string,
  open: (server: McpServerConfig) => Promise<McpPoolOpening<T>>,
  timing: McpPoolTiming = DEFAULT_MCP_POOL_TIMING,
): McpClientPool<T> {
  const entries = new Map<string, Promise<Connected<T>>>()

  const withTimeout = <R>(promise: Promise<R>, label: string): Promise<R> => {
    let timer: ReturnType<typeof setTimeout> | null = null
    const timeout = new Promise<never>((_, reject) => {
      timer = setTimeout(() => reject(new Error(`${label} timed out after ${timing.callTimeoutMs / 1000}s`)), timing.callTimeoutMs)
    })
    return Promise.race([promise, timeout]).finally(() => {
      if (timer) clearTimeout(timer)
    })
  }

  const drop = (key: string) => {
    const entry = entries.get(key)
    entries.delete(key)
    if (!entry) return
    void entry
      .then(
        async (connected) => {
          if (connected.idleTimer) clearTimeout(connected.idleTimer)
          await terminateQuietly(connected.opening.terminator)
          await connected.opening.close()
        },
        () => {},
      )
      .catch((error: Error) => {
        log.warn(`[kanna/${name}] closing MCP client failed`, { message: toError(error).message })
      })
  }

  const scheduleIdleClose = (key: string, connected: Connected<T>) => {
    if (connected.idleTimer) clearTimeout(connected.idleTimer)
    connected.idleTimer = setTimeout(() => drop(key), timing.idleCloseMs)
    connected.idleTimer.unref?.()
  }

  const connect = async (server: McpServerConfig): Promise<Connected<T>> => {
    const opening = await open(server)
    try {
      const value = await withTimeout(opening.handshake, `connecting to ${server.name}`)
      return { value, opening, idleTimer: null }
    } catch (error) {
      await opening.close().catch(() => {})
      throw toError(error)
    }
  }

  return {
    use: async <R>(server: McpServerConfig, run: (value: T) => Promise<R>): Promise<R> => {
      const key = mcpServerKey(server)
      let pending = entries.get(key)
      if (!pending) {
        pending = connect(server)
        entries.set(key, pending)
      }
      try {
        const connected = await pending
        const result = await withTimeout(run(connected.value), `calling ${server.name}`)
        scheduleIdleClose(key, connected)
        return result
      } catch (error) {
        drop(key)
        throw toError(error)
      }
    },
    closeAll: () => {
      for (const key of [...entries.keys()]) drop(key)
    },
  }
}
