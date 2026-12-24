import type { z } from "zod"
import type { fieldDefSchema, fieldOptionSchema } from "#shared/boards/types.schema.ts"
import type {
  boardColumnSchema,
  boardSchema,
  boardTemplateSchema,
  cardActorSchema,
  cardCommentSchema,
  cardDetailSchema,
  cardLinkSchema,
  cardSchema,
  fieldValueSchema,
  remoteSourceRefSchema,
  syncBindingSchema,
  syncConflictSchema,
  templateColumnSchema,
} from "#shared/commands/results/board.ts"
import { oneOf } from "#shared/vocab.ts"


export const BOARD_OWNER_KINDS = ["project", "stack"] as const
export type BoardOwnerKind = (typeof BOARD_OWNER_KINDS)[number]

export const COLUMN_SEMANTICS = ["start", "active", "review", "done"] as const
export type ColumnSemantic = (typeof COLUMN_SEMANTICS)[number]

export type Board = z.output<typeof boardSchema>

export type BoardColumn = z.output<typeof boardColumnSchema>

export const COLUMN_COLOR_TOKENS = ["muted-icon", "info", "success", "warning", "destructive"] as const

export type ColumnColorToken = (typeof COLUMN_COLOR_TOKENS)[number]

export const isColumnColorToken = oneOf(COLUMN_COLOR_TOKENS)


export const FIELD_KINDS = ["text", "longtext", "url", "number", "date", "select", "multiselect", "label"] as const
export type FieldKind = (typeof FIELD_KINDS)[number]

export type FieldOption = z.output<typeof fieldOptionSchema>

export type FieldDef = z.output<typeof fieldDefSchema>

export type FieldValue = z.output<typeof fieldValueSchema>

export type CardContent = Readonly<Record<string, FieldValue>>


export type CardActor = z.output<typeof cardActorSchema>

export type Card = z.output<typeof cardSchema>

export const CARD_LINK_KINDS = ["chat", "worktree", "pr", "card", "cleanup_declined", "blocked_by"] as const
export type CardLinkKind = (typeof CARD_LINK_KINDS)[number]

export type CardLink = z.output<typeof cardLinkSchema>

export type CardComment = z.output<typeof cardCommentSchema>


export type BoardTemplateColumn = z.output<typeof templateColumnSchema>

export type BoardTemplateMapping = BoardTemplateDefinition["mappingDefaults"][number]

export type BoardTemplateDefinition = BoardTemplate["definition"]

export type BoardTemplate = z.output<typeof boardTemplateSchema>


export const REMOTE_KINDS = ["state", "label", "projectField"] as const
export type RemoteKind = (typeof REMOTE_KINDS)[number]

export const SYNC_DIRECTIONS = ["pull", "push", "both"] as const
export type SyncDirection = (typeof SYNC_DIRECTIONS)[number]

export type RemoteSourceRef = z.output<typeof remoteSourceRefSchema>

export type ProviderId = RemoteSourceRef["provider"]

export type SyncBinding = z.output<typeof syncBindingSchema>

export interface ColumnMapping {
  bindingId: string
  columnId: string
  remoteKind: RemoteKind
  remoteValue: string
}

export interface SyncLink {
  cardId: string
  bindingId: string
  externalId: string
  externalUrl: string | null
  fieldWatermarks: Readonly<Record<string, number>>
  lastSyncedAt: number
}

export const OUTBOX_OPS = ["create", "update", "move", "close"] as const
export type OutboxOp = (typeof OUTBOX_OPS)[number]

export interface SyncOutboxEntry {
  id: string
  cardId: string
  bindingId: string
  op: OutboxOp
  payload: Readonly<Record<string, FieldValue | string | number | boolean | null>>
  origin: CardActor
  attempts: number
  nextAttemptAt: number
  lastError: string | null
  heldReason: "agent_push_disabled" | null
}

export const CONFLICT_RESOLUTIONS = ["local", "remote"] as const
export type ConflictResolution = (typeof CONFLICT_RESOLUTIONS)[number]

export type SyncConflict = z.output<typeof syncConflictSchema>


export const isColumnSemantic = oneOf(COLUMN_SEMANTICS)
export const isFieldKind = oneOf(FIELD_KINDS)
export const isSyncDirection = oneOf(SYNC_DIRECTIONS)
export const isRemoteKind = oneOf(REMOTE_KINDS)
export const isOutboxOp = oneOf(OUTBOX_OPS)
export const isBoardOwnerKind = oneOf(BOARD_OWNER_KINDS)
export const isCardLinkKind = oneOf(CARD_LINK_KINDS)

export function findActiveColumn(columns: readonly BoardColumn[]): BoardColumn | null {
  return columns.find((column) => column.semantic === "active") ?? null
}

export function findDoneColumn(columns: readonly BoardColumn[]): BoardColumn | null {
  return columns.find((column) => column.semantic === "done") ?? null
}

export function columnForRemoteState(
  columns: readonly BoardColumn[],
  state: "open" | "closed",
): BoardColumn | null {
  return state === "closed" ? findDoneColumn(columns) : findStartColumn(columns)
}

export function findStartColumn(columns: readonly BoardColumn[]): BoardColumn | null {
  return columns.find((column) => column.semantic === "start") ?? null
}

export function remoteStateOfColumn(
  columns: readonly BoardColumn[],
  columnId: string,
): "open" | "closed" {
  return columns.find((column) => column.id === columnId)?.semantic === "done" ? "closed" : "open"
}


export interface BoardSummary {
  id: string
  title: string
  description: string | null
  columnCount: number
  cardCount: number
  updatedAt: number
}

export interface BoardViewSnapshot {
  board: Board
  columns: BoardColumn[]
  counts: Record<string, number>
  cards: Record<string, Card[]>
  cursors: Record<string, string | null>
  chatLinksByCard: Record<string, string[]>
  newSince: number | null
}

export type CardDetail = z.output<typeof cardDetailSchema>
