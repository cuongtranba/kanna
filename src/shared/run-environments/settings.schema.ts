import { z } from "zod"
import { RUN_HARNESSES } from "#shared/run-environments/provider-traits.ts"
import { ENVIRONMENT_KINDS, FOLDER_POLICIES, VARIABLE_SCOPES } from "#shared/run-environments/vocabulary.ts"

const providerRuleSchema = z.object({ allowed: z.boolean(), slotLimit: z.number() })
const variableScopeSchema = z.enum(VARIABLE_SCOPES)

export const environmentVariablePublicSchema = z.object({
  id: z.string(),
  name: z.string(),
  value: z.string().nullable(),
  secret: z.boolean(),
  scope: variableScopeSchema,
})

export const environmentVariableInputSchema = z.object({
  id: z.string().optional(),
  name: z.string(),
  value: z.string().nullable(),
  scope: variableScopeSchema,
})

export const runEnvironmentPublicSchema = z.object({
  id: z.string(),
  kind: z.enum(ENVIRONMENT_KINDS),
  name: z.string(),
  enabled: z.boolean(),
  isDefault: z.boolean(),
  slots: z.number(),
  keptSlots: z.number(),
  providers: z.record(z.enum(RUN_HARNESSES), providerRuleSchema),
  warmProcesses: z.number(),
  variables: z.array(environmentVariablePublicSchema),
  folderPolicy: z.enum(FOLDER_POLICIES),
})

export const runEnvironmentInputSchema = z.object({ kind: z.literal("cloud") })

export const runEnvironmentPatchSchema = z.object({
  enabled: z.boolean(),
  isDefault: z.literal(true),
  slots: z.number(),
  keptSlots: z.number(),
  providers: z.partialRecord(z.enum(RUN_HARNESSES), providerRuleSchema.partial()),
  warmProcesses: z.number(),
  variables: z.array(environmentVariableInputSchema),
  folderPolicy: z.enum(FOLDER_POLICIES),
}).partial()

export const runQuotaPauseSchema = z.object({ claude: z.number(), codex: z.number() })
