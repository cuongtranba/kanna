import type { z } from "zod"
import type { mintRequestSchema, revokeRequestSchema } from "#shared/session-share/types.schema.ts"
import type { JsonObject, JsonValue } from "#shared/json.ts"
import type { TranscriptEntry } from "#shared/transcript-types.ts"

export const CHAT_SNAPSHOT_VERSION = 2 as const

export interface ChatMeta {
  id: string
  title: string
  model: string
  createdAt: number
}

export type ChatSnapshotMessage =
  | { kind: "user_prompt"; id: string; createdAt: number; text: string }
  | { kind: "assistant_text"; id: string; createdAt: number; text: string }
  | { kind: "assistant_thinking"; id: string; createdAt: number; text: string }
  | { kind: "tool_call"; id: string; createdAt: number; name: string; input: JsonValue }
  | { kind: "tool_result"; id: string; createdAt: number; toolCallId: string; output: JsonValue; isError: boolean }
  | { kind: "diff"; id: string; createdAt: number; path: string; patch: string }
  | { kind: "terminal_chunk"; id: string; createdAt: number; chunk: string }
  | { kind: "omitted"; id: string; createdAt: number; reason: "too_large" }

export interface AttachmentManifestEntry {
  filename: string
  sizeBytes: number
  inlineBase64?: string
}

export type FrozenDataset =
  | { status: "ok"; rows: JsonObject[] }
  | { status: "unavailable"; message: string }

export interface ChatSnapshotV1 {
  version: 1
  chatMeta: ChatMeta
  messages: ChatSnapshotMessage[]
  attachmentsManifest: AttachmentManifestEntry[]
}

export interface ChatSnapshotV2 {
  version: typeof CHAT_SNAPSHOT_VERSION
  chatMeta: ChatMeta
  entries: TranscriptEntry[]
  datasets: Record<string, FrozenDataset>
  attachmentsManifest: AttachmentManifestEntry[]
}

export type ChatSnapshot = ChatSnapshotV1 | ChatSnapshotV2

export type ShareError =
  | { kind: "chat_not_found"; chatId: string }
  | { kind: "snapshot_too_large"; sizeBytes: number }
  | { kind: "snapshot_write_failed"; message: string }
  | { kind: "not_found" }
  | { kind: "revoked" }
  | { kind: "expired"; expiredAt: number }
  | { kind: "snapshot_read_failed"; message: string }

export interface ShareSummary {
  tokenId: string
  chatId: string
  url: string
  expiresAt: number
  createdAt: number
  revoked: boolean
}

export type MintRequest = z.output<typeof mintRequestSchema>

export interface MintResponse {
  summary: ShareSummary
}

export type RevokeRequest = z.output<typeof revokeRequestSchema>
