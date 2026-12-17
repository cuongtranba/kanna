import type { DatasetDecl } from "#shared/genui/index.ts"
import type { FrozenDataset } from "#shared/session-share/types.ts"
import type { TranscriptEntry } from "#shared/transcript-types.ts"
import type { SnapshotChat, SnapshotSources } from "#server/session-share/snapshot-builder.ts"

export interface SnapshotChatStore {
  getChat(chatId: string): { id: string; title?: string | null; createdAt?: number } | null
  getMessages(chatId: string): TranscriptEntry[]
}

export interface SnapshotDatasetFreezer {
  freeze(chatId: string, decl: DatasetDecl): Promise<FrozenDataset>
}

export function createSnapshotSources(store: SnapshotChatStore, datasets: SnapshotDatasetFreezer): SnapshotSources {
  return {
    getChat(chatId): SnapshotChat | null {
      const chat = store.getChat(chatId)
      if (!chat) return null
      return { id: chat.id, title: chat.title ?? "Untitled chat", createdAt: chat.createdAt ?? 0 }
    },
    getTranscript: (chatId) => store.getMessages(chatId),
    freezeDataset: (chatId, decl) => datasets.freeze(chatId, decl),
    getAttachments: () => [],
  }
}
