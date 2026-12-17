import { z } from "zod"
import { boundViolation } from "#shared/numeric.ts"
import { assertParity } from "#shared/type-parity.ts"
import { TIME_BUDGET_MINUTES_BOUND } from "#shared/run-time.ts"
import {
  HARNESS_ALLOWED_DOMAINS_MAX,
  HARNESS_BOUNDARIES,
  HARNESS_DOMAIN_PATTERN,
  HARNESS_IDENTITIES,
  HARNESS_MODEL_ID_MAX_CHARS,
  HARNESS_NETWORKS,
  isHarnessEffortFor,
  type HarnessDefaultProvider,
  type HarnessProfile,
} from "#shared/harness-profile.ts"

function providerDefaultsSchema(provider: HarnessDefaultProvider) {
  return z.object({
    model: z.string().trim().min(1).max(HARNESS_MODEL_ID_MAX_CHARS).optional(),
    effort: z.string().refine((effort) => isHarnessEffortFor(provider, effort), "Unknown reasoning effort").optional(),
  })
}

const allowedDomainsSchema = z
  .array(z.string().trim().toLowerCase().regex(HARNESS_DOMAIN_PATTERN, "Not a domain name"))
  .max(HARNESS_ALLOWED_DOMAINS_MAX)
  .transform((domains) => [...new Set(domains)])

export const harnessProfileSchema = z.object({
  boundary: z.enum(HARNESS_BOUNDARIES),
  network: z.enum(HARNESS_NETWORKS),
  allowedDomains: allowedDomainsSchema,
  sections: z.object({ genui: z.boolean(), mermaid: z.boolean(), workflow: z.boolean() }),
  identity: z.enum(HARNESS_IDENTITIES),
  defaults: z.object({
    claude: providerDefaultsSchema("claude").optional(),
    codex: providerDefaultsSchema("codex").optional(),
    antigravity: providerDefaultsSchema("antigravity").optional(),
  }),
  unattendedTimeBudgetMinutes: z
    .number()
    .refine((minutes) => boundViolation(TIME_BUDGET_MINUTES_BOUND, minutes) === null, "Outside the time budget range")
    .optional(),
})

assertParity<z.output<typeof harnessProfileSchema>, HarnessProfile>()
