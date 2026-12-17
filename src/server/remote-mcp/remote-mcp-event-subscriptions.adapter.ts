import { chmod, mkdir, readFile, rename, writeFile } from "node:fs/promises"
import path from "node:path"
import { isErrnoException } from "#shared/errors.ts"
import { safeJsonParse } from "#shared/json.ts"
import { log } from "#shared/log.ts"
import {
  EVENT_SUBSCRIPTIONS_FILE,
  SUBSCRIPTION_FILE,
  type EventSubscriptionStorage,
  type SubscriptionRecord,
} from "#server/remote-mcp/remote-mcp-event-subscription-record.ts"

const PRIVATE_FILE_MODE = 0o600

export function createEventSubscriptionFile(dataDir: string): EventSubscriptionStorage {
  const file = path.join(dataDir, EVENT_SUBSCRIPTIONS_FILE)
  return {
    async load(): Promise<SubscriptionRecord[]> {
      let text: string
      try {
        text = await readFile(file, "utf8")
      } catch (error) {
        if (isErrnoException(error) && error.code === "ENOENT") return []
        throw error
      }
      const parsed = SUBSCRIPTION_FILE.safeParse(safeJsonParse(text))
      if (!parsed.success) {
        log.warn("[remote-mcp] ignoring unreadable event subscriptions file")
        return []
      }
      return parsed.data.subscriptions
    },
    async save(records) {
      await mkdir(dataDir, { recursive: true })
      const staging = `${file}.tmp`
      await writeFile(staging, JSON.stringify({ version: 1, subscriptions: records }), { mode: PRIVATE_FILE_MODE })
      await chmod(staging, PRIVATE_FILE_MODE)
      await rename(staging, file)
    },
  }
}
