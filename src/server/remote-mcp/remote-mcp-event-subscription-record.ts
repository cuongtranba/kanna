import { z } from "zod"
import { toJsonObject } from "#server/json-boundary.ts"

export const EVENT_SUBSCRIPTIONS_FILE = "remote-mcp-event-subscriptions.json"

const EVENT_ARGUMENTS = z.record(z.string(), z.json()).transform((value) => toJsonObject(value))

export const SUBSCRIPTION_RECORD = z.object({
  id: z.string(),
  principal: z.string(),
  name: z.string(),
  arguments: EVENT_ARGUMENTS,
  url: z.string(),
  secret: z.string(),
  previousSecret: z.object({ secret: z.string(), expiresAt: z.number() }).optional(),
  expiresAt: z.number(),
  createdAt: z.number(),
})

export const SUBSCRIPTION_FILE = z.object({ version: z.literal(2), subscriptions: z.array(SUBSCRIPTION_RECORD) })

export type SubscriptionRecord = z.infer<typeof SUBSCRIPTION_RECORD>
