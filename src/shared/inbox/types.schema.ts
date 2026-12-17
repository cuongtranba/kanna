import { z } from "zod"
import {
  INBOX_DRAFT_ORIGINS,
  INBOX_OUTBOUND_BYS,
  INBOX_OUTBOUND_STATUSES,
  INBOX_PROPOSAL_STATUSES,
  INBOX_SOURCE_KINDS,
  INBOX_THREAD_STATES,
  INBOX_VERDICTS,
  type InboxActivityItem,
  type InboxFilter,
  type InboxThread,
} from "#shared/inbox/types.ts"
import { INBOX_AUTONOMY_LEVELS } from "#shared/inbox/autonomy.ts"
import { HARNESS_PROBLEM_RETRY_ROUTES } from "#shared/harness-problem.ts"
import { BUS_SOURCE_KINDS, type BusSource } from "#shared/service-bus/envelope.ts"
import { jsonValueSchema } from "#shared/genui/json-schema.ts"
import { assertParity } from "#shared/type-parity.ts"

export const inboxFilterSchema = z.object({
  sourceKind: z.enum(BUS_SOURCE_KINDS).optional(),
  projectId: z.string().optional(),
  chatId: z.string().optional(),
  attentionOnly: z.boolean().optional(),
  sentByAgent: z.boolean().optional(),
})

export const busSourceSchema = z.discriminatedUnion("kind", [
  z.object({ kind: z.literal("store"), log: z.string() }),
  z.object({ kind: z.literal("transcript"), chatId: z.string() }),
  z.object({ kind: z.literal("webhook"), hookId: z.string(), hookName: z.string() }),
  z.object({
    kind: z.literal("mcp"),
    sourceId: z.string(),
    sourceName: z.string(),
    serverId: z.string(),
    serverName: z.string(),
  }),
  z.object({ kind: z.literal("inbox") }),
])

export const inboundMessageSchema = z.object({
  id: z.string(),
  deliveryId: z.string(),
  ts: z.number(),
  payload: jsonValueSchema,
  preview: z.string(),
  text: z.string().optional(),
})

const tolerantOptionalString = z.string().optional().catch(undefined)

export const inboxReportSchema = z.object({
  verdict: z.enum(INBOX_VERDICTS),
  summary: z.string(),
  draftReply: tolerantOptionalString,
  at: z.number(),
  chatId: z.string(),
})

export const inboxOutboundProvenanceSchema = z.object({
  id: z.string(),
  confidence: z.number(),
  reason: z.string(),
})

export const inboxOutboundMessageSchema = z.object({
  id: z.string(),
  ts: z.number(),
  text: z.string(),
  by: z.enum(INBOX_OUTBOUND_BYS),
  proposal: inboxOutboundProvenanceSchema.optional(),
  status: z.enum(INBOX_OUTBOUND_STATUSES),
  error: z.string().optional(),
  resultId: z.string().optional(),
  settledAt: z.number().optional(),
  retryOf: z.string().optional(),
})

export const inboxDraftSchema = z.object({
  id: z.string(),
  text: z.string(),
  at: z.number(),
  origin: z.enum(INBOX_DRAFT_ORIGINS),
  instruction: z.string().optional(),
})

export const inboxProposalSchema = z.object({
  id: z.string(),
  text: z.string(),
  confidence: z.number(),
  reason: z.string(),
  at: z.number(),
  status: z.enum(INBOX_PROPOSAL_STATUSES),
  scheduledFor: z.number().optional(),
  blockedBy: z.string().optional(),
})

const inboxThreadSchema = z.object({
  id: z.string(),
  sourceKind: z.enum(INBOX_SOURCE_KINDS),
  sourceId: z.string(),
  sourceName: z.string(),
  threadKey: z.string(),
  sender: z.string(),
  messages: z.array(inboundMessageSchema),
  outbound: z.array(inboxOutboundMessageSchema),
  drafts: z.array(inboxDraftSchema).default([]),
  chatId: z.string().optional(),
  state: z.enum(INBOX_THREAD_STATES),
  report: inboxReportSchema.optional(),
  unread: z.boolean(),
  lastMessageAt: z.number(),
  replyCount: z.number(),
  pendingScheduleId: z.string().optional(),
  autonomy: z.enum(INBOX_AUTONOMY_LEVELS).optional(),
  agentPausedUntil: z.number().optional(),
  snoozedUntil: z.number().optional(),
  proposal: inboxProposalSchema.optional(),
  muted: z.boolean().default(false),
})

export const inboxThreadHeaderSchema = inboxThreadSchema.pick({
  id: true,
  sourceKind: true,
  sourceId: true,
  sourceName: true,
  threadKey: true,
  sender: true,
})

export const inboxActivityItemSchema = z.object({
  id: z.string(),
  ts: z.number(),
  subject: z.string(),
  source: busSourceSchema,
  chatId: tolerantOptionalString,
  projectId: tolerantOptionalString,
  title: z.string(),
  preview: z.string(),
  payload: jsonValueSchema,
  attention: z.boolean(),
  unread: z.boolean(),
  retried: z.object({ at: z.number(), route: z.enum(HARNESS_PROBLEM_RETRY_ROUTES) }).optional(),
})

export const inboxPageSchema = z.object({
  threads: z.array(inboxThreadSchema),
  items: z.array(inboxActivityItemSchema),
})

export type InboxPage = z.output<typeof inboxPageSchema>

assertParity<z.output<typeof busSourceSchema>, BusSource>()
assertParity<z.output<typeof inboxThreadSchema>, InboxThread>()
assertParity<z.output<typeof inboxActivityItemSchema>, InboxActivityItem>()
assertParity<z.output<typeof inboxFilterSchema>, InboxFilter>()
