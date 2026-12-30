import { z } from "zod"
import { CRON_MODES } from "#shared/cron/types.ts"
import { agentProviderSchema } from "#shared/core-types.schema.ts"
import { strictModelOptionsSchema } from "#shared/provider-model-types.schema.ts"
import { TIME_BUDGET_MINUTES_BOUND } from "#shared/run-time.ts"

export const cronModeSchema = z.enum(CRON_MODES)

export const cronFieldSchema = z.discriminatedUnion("kind", [
  z.object({ kind: z.literal("any") }),
  z.object({ kind: z.literal("values"), values: z.array(z.number()).readonly() }),
])

export const cronScheduleSchema = z.discriminatedUnion("type", [
  z.object({
    type: z.literal("cron"),
    expression: z.string(),
    second: cronFieldSchema.optional(),
    minute: cronFieldSchema,
    hour: cronFieldSchema,
    dom: cronFieldSchema,
    month: cronFieldSchema,
    dow: cronFieldSchema,
  }),
  z.object({ type: z.literal("interval"), ms: z.number() }),
])

export const cronJobPatchSchema = z.strictObject({
  instruction: z.string().optional(),
  mode: cronModeSchema.optional(),
  schedule: cronScheduleSchema.optional(),
  scheduleText: z.string().optional(),
  provider: agentProviderSchema.optional(),
  model: z.string().min(1).optional(),
  modelOptions: strictModelOptionsSchema.optional(),
  environmentId: z.string().min(1).optional().describe("Id of a run environment from the settings"),
  timeBudgetMinutes: z.number().int().min(TIME_BUDGET_MINUTES_BOUND.min).max(TIME_BUDGET_MINUTES_BOUND.max).nullable().optional(),
})

