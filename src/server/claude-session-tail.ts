import { createHash, type Hash } from "node:crypto"
import type { EventStore } from "#server/event-store.ts"
import type { ChatRecord } from "#server/events.ts"
import { decodeClaudeSessionLines } from "#server/claude-session-decode.ts"
import { mapClaudeRecordsToEntries, sourceUuidsOfEntries } from "#server/claude-session-mapper.ts"
import { foldTitleSources, importedTitleBackfill, type ClaudeSessionTitleSources } from "#server/claude-session-title.ts"
import { readSessionBytesFrom } from "#server/followed-session-io.adapter.ts"

export type ClaudeSessionTailStore = Pick<
  EventStore,
  "state" | "getMessages" | "appendMessage" | "setSourceHash" | "renameChat"
>

export interface ClaudeSessionTail {
  pull(): Promise<void>
}

export interface ClaudeSessionTailArgs {
  chatId: string
  sourcePath: string
  store: ClaudeSessionTailStore
  readFrom?: (filePath: string, offset: number) => Uint8Array | null
}

interface TailCursor {
  offset: number
  readonly hasher: Hash
  readonly importedUuids: Set<string>
  titles: ClaudeSessionTitleSources
  sourceHash: string | null
}

const NEWLINE = 0x0a

export function createClaudeSessionTail({
  chatId,
  sourcePath,
  store,
  readFrom = readSessionBytesFrom,
}: ClaudeSessionTailArgs): ClaudeSessionTail {
  const decoder = new TextDecoder()
  let cursor: TailCursor | null = null

  function seed(chat: ChatRecord): TailCursor {
    return {
      offset: 0,
      hasher: createHash("md5"),
      importedUuids: sourceUuidsOfEntries(store.getMessages(chatId)),
      titles: foldTitleSources([]),
      sourceHash: chat.sourceHash,
    }
  }

  async function advance(chat: ChatRecord, current: TailCursor, seeding: boolean): Promise<void> {
    const bytes = readFrom(sourcePath, current.offset)
    if (!bytes) {
      cursor = null
      return
    }
    const complete = bytes.lastIndexOf(NEWLINE) + 1
    if (complete === 0) return
    const chunk = bytes.subarray(0, complete)
    current.offset += complete
    current.hasher.update(chunk)

    const records = decodeClaudeSessionLines(decoder.decode(chunk))
    current.titles = foldTitleSources(records, current.titles)
    const fresh = records.filter((record) => (record.uuid ? !current.importedUuids.has(record.uuid) : !seeding))
    for (const entry of mapClaudeRecordsToEntries(fresh)) {
      await store.appendMessage(chatId, entry)
    }
    for (const record of fresh) {
      if (record.uuid) current.importedUuids.add(record.uuid)
    }

    const title = importedTitleBackfill(chat.title, current.titles)
    if (title) await store.renameChat(chatId, title)

    const sourceHash = current.hasher.copy().digest("hex")
    if (sourceHash !== chat.sourceHash) await store.setSourceHash(chatId, sourceHash)
    current.sourceHash = sourceHash
  }

  return {
    async pull() {
      const chat = store.state.chatsById.get(chatId)
      if (!chat || chat.deletedAt) return
      if (cursor && cursor.sourceHash !== chat.sourceHash) cursor = null
      const seeding = cursor === null
      const current = cursor ?? seed(chat)
      cursor = current
      try {
        await advance(chat, current, seeding)
      } catch (error) {
        cursor = null
        throw error
      }
    },
  }
}
