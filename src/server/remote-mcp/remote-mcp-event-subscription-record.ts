import { z } from "zod"
import { toJsonObject } from "#server/json-boundary.ts"
import { OPERATION_STATUSES } from "#server/remote-mcp/remote-mcp-operations.ts"

export const EVENT_SUBSCRIPTIONS_FILE = "remote-mcp-event-subscriptions.json"

export const EVENT_ARGUMENTS = z.record(z.string(), z.json()).transform((value) => toJsonObject(value))

export const SUBSCRIPTION_RECORD = z.object({
  id: z.string(),
  principal: z.string(),
  name: z.string(),
  arguments: EVENT_ARGUMENTS,
  url: z.string(),
  secret: z.string(),
  previousSecret: z.string().optional(),
  previousSecretUntil: z.number().optional(),
  refreshBefore: z.number(),
  verifiedAt: z.number(),
  lastStatus: z.enum(OPERATION_STATUSES).optional(),
})

export const SUBSCRIPTION_FILE = z.object({ version: z.literal(1), subscriptions: z.array(SUBSCRIPTION_RECORD) })

export type SubscriptionRecord = z.infer<typeof SUBSCRIPTION_RECORD>

export interface EventSubscriptionStorage {
  load(): Promise<SubscriptionRecord[]>
  save(records: readonly SubscriptionRecord[]): Promise<void>
}
