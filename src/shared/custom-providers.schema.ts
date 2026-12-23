import { z } from "zod"
import type { CustomProviderInput, CustomProviderModel, CustomProviderPatch, CustomProviderPublic } from "#shared/custom-providers.ts"
import { assertParity } from "#shared/type-parity.ts"

export const customProviderModelSchema = z.object({ id: z.string(), label: z.string() })

export const customProviderInputSchema = z.object({
  id: z.string(),
  label: z.string(),
  baseUrl: z.string(),
  apiKey: z.string(),
  models: z.array(customProviderModelSchema),
  contextWindow: z.number().optional(),
})

export const customProviderPublicSchema = z.object({
  id: z.string(),
  label: z.string(),
  baseUrl: z.string(),
  apiKeyHint: z.string().nullable(),
  models: z.array(customProviderModelSchema),
  contextWindow: z.number().optional(),
  createdAt: z.number(),
  updatedAt: z.number(),
})

export const customProviderPatchSchema = z.object({
  label: z.string().optional(),
  baseUrl: z.string().optional(),
  apiKey: z.string().optional(),
  models: z.array(customProviderModelSchema).optional(),
  contextWindow: z.number().nullable().optional(),
})

assertParity<z.output<typeof customProviderModelSchema>, CustomProviderModel>()
assertParity<z.output<typeof customProviderInputSchema>, CustomProviderInput>()
assertParity<z.output<typeof customProviderPatchSchema>, CustomProviderPatch>()
assertParity<z.output<typeof customProviderPublicSchema>, CustomProviderPublic>()
