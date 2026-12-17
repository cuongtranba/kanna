import { z } from "zod"
import type { ChatPermissionPolicyOverride, ToolRequestDecision } from "#shared/permission-policy.ts"
import { jsonValueSchema } from "#shared/genui/json-schema.ts"
import { assertParity } from "#shared/type-parity.ts"

export const chatPermissionPolicyOverrideSchema = z.object({
  defaultAction: z.enum(["ask", "auto-allow", "auto-deny"]).optional(),
  readPathDeny: z.array(z.string()).optional(),
  writePathDeny: z.array(z.string()).optional(),
})

export const toolRequestDecisionSchema = z.object({
  kind: z.enum(["allow", "deny", "answer"]),
  payload: jsonValueSchema.optional(),
  reason: z.string().optional(),
})

assertParity<z.output<typeof chatPermissionPolicyOverrideSchema>, ChatPermissionPolicyOverride>()
assertParity<z.output<typeof toolRequestDecisionSchema>, ToolRequestDecision>()
