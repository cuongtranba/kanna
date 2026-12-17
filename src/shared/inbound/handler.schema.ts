import { z } from "zod"
import { INBOUND_HANDLER_MODES, INBOUND_HANDLINGS, type InboundHandler } from "#shared/inbound/handler.ts"
import { agentProviderSchema } from "#shared/core-types.schema.ts"
import { assertParity } from "#shared/type-parity.ts"

export const inboundHandlerModeSchema = z.enum(INBOUND_HANDLER_MODES)

export const inboundHandlingSchema = z.enum(INBOUND_HANDLINGS)

export const inboundHandlerSchema = z.object({
  mode: inboundHandlerModeSchema,
  handling: inboundHandlingSchema.optional(),
  chatId: z.string().optional(),
  projectId: z.string().optional(),
  template: z.string(),
  replyHint: z.string(),
  pushEnabled: z.boolean(),
  pushPreview: z.boolean().optional(),
  provider: agentProviderSchema.optional(),
  model: z.string().optional(),
})

assertParity<z.output<typeof inboundHandlerSchema>, InboundHandler>()
