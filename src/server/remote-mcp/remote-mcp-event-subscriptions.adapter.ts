import { chmod, mkdir, readFile, rename, writeFile } from "node:fs/promises"
import path from "node:path"
import type { WebhookSubscriptionRecord, WebhookSubscriptionStore } from "@modelcontextprotocol/server/ext/events"
import { isErrnoException } from "#shared/errors.ts"
import { safeJsonParse } from "#shared/json.ts"
import { log } from "#shared/log.ts"
import {
  EVENT_SUBSCRIPTIONS_FILE,
  SUBSCRIPTION_FILE,
  SUBSCRIPTION_RECORD,
  type SubscriptionRecord,
} from "#server/remote-mcp/remote-mcp-event-subscription-record.ts"

const PRIVATE_FILE_MODE = 0o600

async function readRecords(file: string): Promise<Map<string, SubscriptionRecord>> {
  let text: string
  try {
    text = await readFile(file, "utf8")
  } catch (error) {
    if (isErrnoException(error) && error.code === "ENOENT") return new Map()
    throw error
  }
  const parsed = SUBSCRIPTION_FILE.safeParse(safeJsonParse(text))
  if (!parsed.success) {
    log.warn("[remote-mcp] ignoring an event subscriptions file this version cannot read; clients subscribe again")
    return new Map()
  }
  return new Map(parsed.data.subscriptions.map((record) => [record.id, record]))
}

export function createWebhookSubscriptionFile(dataDir: string): WebhookSubscriptionStore {
  const file = path.join(dataDir, EVENT_SUBSCRIPTIONS_FILE)
  let loaded: Promise<Map<string, SubscriptionRecord>> | null = null
  let writing: Promise<void> = Promise.resolve()

  const records = () => (loaded ??= readRecords(file))

  async function writeSnapshot(snapshot: readonly SubscriptionRecord[]) {
    await mkdir(dataDir, { recursive: true })
    const staging = `${file}.tmp`
    await writeFile(staging, JSON.stringify({ version: 2, subscriptions: snapshot }), { mode: PRIVATE_FILE_MODE })
    await chmod(staging, PRIVATE_FILE_MODE)
    await rename(staging, file)
  }

  function save(current: Map<string, SubscriptionRecord>): Promise<void> {
    const snapshot = [...current.values()]
    const write = () => writeSnapshot(snapshot)
    writing = writing.then(write, write)
    return writing
  }

  return {
    async get(id) {
      return (await records()).get(id)
    },
    async put(record: WebhookSubscriptionRecord) {
      const current = await records()
      current.set(record.id, SUBSCRIPTION_RECORD.parse(record))
      await save(current)
    },
    async delete(id) {
      const current = await records()
      if (!current.delete(id)) return false
      await save(current)
      return true
    },
    async *listByName(name) {
      for (const record of [...(await records()).values()]) {
        if (record.name === name) yield record
      }
    },
  }
}
