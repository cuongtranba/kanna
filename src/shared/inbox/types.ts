import type { z } from "zod"
import type {
  inboundMessageSchema,
  inboxActivityItemSchema,
  inboxDraftSchema,
  inboxFilterSchema,
  inboxOutboundMessageSchema,
  inboxProposalSchema,
  inboxReportSchema,
  inboxThreadSchema,
} from "#shared/inbox/types.schema.ts"
import { oneOf } from "#shared/vocab.ts"

export const INBOX_THREAD_STATES = ["new", "needs_you", "fyi", "handled", "replied", "archived"] as const
export type InboxThreadState = (typeof INBOX_THREAD_STATES)[number]

export const INBOX_UNSNOOZE_REASONS = ["time", "message", "user"] as const
export type InboxUnsnoozeReason = (typeof INBOX_UNSNOOZE_REASONS)[number]

export const INBOX_VERDICTS = ["needs_you", "fyi", "handled"] as const
export type InboxVerdict = (typeof INBOX_VERDICTS)[number]

export const INBOX_SOURCE_KINDS = ["webhook", "mcp"] as const
export type InboxSourceKind = (typeof INBOX_SOURCE_KINDS)[number]

export const INBOX_OUTBOUND_SETTLED_STATUSES = ["sent", "failed", "unknown"] as const
export type InboxOutboundSettledStatus = (typeof INBOX_OUTBOUND_SETTLED_STATUSES)[number]

export const INBOX_OUTBOUND_STATUSES = ["pending", ...INBOX_OUTBOUND_SETTLED_STATUSES] as const
export type InboxOutboundStatus = (typeof INBOX_OUTBOUND_STATUSES)[number]

export const INBOX_OUTBOUND_BYS = ["you", "approved", "agent"] as const
export type InboxOutboundBy = (typeof INBOX_OUTBOUND_BYS)[number]

export type InboxOutboundProvenance = NonNullable<InboxOutboundMessage["proposal"]>

export type InboxOutboundMessage = z.output<typeof inboxOutboundMessageSchema>

export const INBOX_OUTBOUND_RESTART_ERROR = "Kanna restarted before the send finished"

export type InboundMessage = z.output<typeof inboundMessageSchema>

export type InboxReport = z.output<typeof inboxReportSchema>

export const INBOX_DRAFT_ORIGINS = ["triage", "ask", "proposal"] as const
export type InboxDraftOrigin = (typeof INBOX_DRAFT_ORIGINS)[number]

export type InboxDraft = z.output<typeof inboxDraftSchema>

export const INBOX_PROPOSAL_STATUSES = ["open", "scheduled"] as const
export type InboxProposalStatus = (typeof INBOX_PROPOSAL_STATUSES)[number]

export const INBOX_PROPOSAL_RESOLUTIONS = ["sent", "rejected", "cancelled", "expired"] as const
export type InboxProposalResolution = (typeof INBOX_PROPOSAL_RESOLUTIONS)[number]

export type InboxProposal = z.output<typeof inboxProposalSchema>

export interface InboxProposeSend {
  text: string
  confidence: number
  reason: string
}

export const INBOX_PROPOSAL_RESTART_BLOCKED_BY = "Kanna restarted before the auto-send"

export type InboxThread = z.output<typeof inboxThreadSchema>

export type InboxActivityItem = z.output<typeof inboxActivityItemSchema>

export type InboxFilter = z.output<typeof inboxFilterSchema>

export interface InboxSnapshot {
  threads: InboxThread[]
  items: InboxActivityItem[]
  unreadCount: number
  total: number
}

export const INBOX_MAX_ITEMS = 2000
export const INBOX_SUMMARY_MAX_CHARS = 600
export const INBOX_DRAFT_MAX_CHARS = 4000
export const INBOX_REPLY_MAX_CHARS = 8000
export const INBOX_UNREAD_KEEP_MS = 7 * 24 * 60 * 60 * 1000
export const INBOX_PREVIEW_MAX_CHARS = 160
export const INBOX_MESSAGE_TEXT_MAX_CHARS = 4000
export const INBOX_THREAD_MAX_MESSAGES = 50
export const INBOX_THREAD_MAX_DRAFTS = 5
export const INBOX_DRAFT_INSTRUCTION_MAX_CHARS = 200

export const isInboxVerdict = oneOf(INBOX_VERDICTS)
