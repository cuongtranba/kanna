import { datasetFreezeKey, extractKannaUiFences, parseGenUISpec, type DatasetDecl } from "#shared/genui/index.ts"
import {
  CHAT_SNAPSHOT_VERSION,
  type AttachmentManifestEntry,
  type ChatMeta,
  type ChatSnapshotV2,
  type FrozenDataset,
} from "#shared/session-share/types.ts"
import type { TranscriptEntry } from "#shared/transcript-types.ts"
import { shareableEntries } from "#server/session-share/shareable-entries.ts"

export type SnapshotChat = Omit<ChatMeta, "model">

export interface SnapshotSources {
  getChat(chatId: string): SnapshotChat | null
  getTranscript(chatId: string): TranscriptEntry[]
  freezeDataset(chatId: string, decl: DatasetDecl): Promise<FrozenDataset>
  getAttachments(chatId: string): AttachmentManifestEntry[]
}

function viewDatasets(entries: readonly TranscriptEntry[]): Map<string, DatasetDecl> {
  const found = new Map<string, DatasetDecl>()
  for (const entry of entries) {
    if (entry.kind !== "assistant_text") continue
    for (const fence of extractKannaUiFences(entry.text)) {
      if (!fence.closed) continue
      const parsed = parseGenUISpec(fence.source)
      if (!parsed.ok) continue
      for (const decl of Object.values(parsed.spec.datasets ?? {})) {
        if (decl.source !== "inline") found.set(datasetFreezeKey(decl), decl)
      }
    }
  }
  return found
}

function sessionModel(transcript: readonly TranscriptEntry[]): string {
  const systemInit = transcript.find((entry) => entry.kind === "system_init")
  return systemInit?.kind === "system_init" ? systemInit.model : "unknown"
}

async function freezeDatasets(
  sources: SnapshotSources,
  chatId: string,
  entries: readonly TranscriptEntry[],
): Promise<Record<string, FrozenDataset>> {
  const frozen = await Promise.all([...viewDatasets(entries)].map(async ([key, decl]) =>
    [key, await sources.freezeDataset(chatId, decl)] as const))
  return Object.fromEntries(frozen)
}

export async function buildChatSnapshot(sources: SnapshotSources, chatId: string): Promise<ChatSnapshotV2 | null> {
  const chat = sources.getChat(chatId)
  if (!chat) return null
  const transcript = sources.getTranscript(chatId)
  const entries = shareableEntries(transcript)
  return {
    version: CHAT_SNAPSHOT_VERSION,
    chatMeta: { id: chat.id, title: chat.title, model: sessionModel(transcript), createdAt: chat.createdAt },
    entries,
    datasets: await freezeDatasets(sources, chatId, entries),
    attachmentsManifest: sources.getAttachments(chatId),
  }
}
