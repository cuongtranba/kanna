import { z } from "zod"
import { isJsonArray, isJsonObject, safeJsonParse } from "#shared/json.ts"
import { agentProviderSchema } from "#shared/core-types.schema.ts"
import { inboundHandlerModeSchema, inboundHandlingSchema } from "#shared/inbound/handler.schema.ts"
import { webhookKindSchema } from "#shared/webhooks/types.schema.ts"
import { createSecretJsonStore } from "#server/secret-json-store.adapter.ts"
import { optionalHookFields, type StoredWebhook, type WebhookStorePort } from "#server/webhooks/webhook-registry.ts"

const FILE_NAME = "webhooks.json"

const optionalText = z.string().optional().catch(undefined)

const requiredFieldsSchema = z.object({
  id: z.string(),
  name: z.string(),
  secret: z.string(),
  template: z.string(),
  mode: inboundHandlerModeSchema,
  enabled: z.boolean(),
  createdAt: z.number(),
  updatedAt: z.number(),
  kind: webhookKindSchema.default("generic"),
})

const optionalFieldsSchema = z.object({
  handling: inboundHandlingSchema.optional().catch(undefined),
  provider: agentProviderSchema.optional().catch(undefined),
  chatId: optionalText,
  projectId: optionalText,
  model: optionalText,
  threadKeyPath: optionalText,
  senderPath: optionalText,
  replyHint: optionalText,
  filter: optionalText,
})

export function parseStoredWebhooks(text: string): StoredWebhook[] {
  const parsed = safeJsonParse(text)
  if (!isJsonObject(parsed) || !isJsonArray(parsed.hooks)) return []
  return parsed.hooks.flatMap((entry) => {
    const required = requiredFieldsSchema.safeParse(entry)
    return required.success ? [{ ...required.data, ...optionalHookFields(optionalFieldsSchema.parse(entry)) }] : []
  })
}

export function createFileWebhookStore(dataDir: string): WebhookStorePort {
  return createSecretJsonStore(dataDir, FILE_NAME, "hooks", parseStoredWebhooks)
}
