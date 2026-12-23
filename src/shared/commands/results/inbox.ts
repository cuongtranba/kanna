import { z } from "zod"
import { HARNESS_PROBLEM_RETRY_ROUTES } from "#shared/harness-problem.ts"

export const inboxReplyResultSchema = z.discriminatedUnion("mode", [
  z.object({ mode: z.literal("direct"), outboundId: z.string() }),
  z.object({ mode: z.literal("agent"), chatId: z.string() }),
])

export const inboxRetryProblemResultSchema = z.object({ route: z.enum(HARNESS_PROBLEM_RETRY_ROUTES) })

export const inboxOutboundIdResultSchema = z.object({ outboundId: z.string() })
