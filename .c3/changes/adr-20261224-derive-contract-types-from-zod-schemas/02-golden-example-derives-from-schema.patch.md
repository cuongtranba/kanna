---
target: rule-strong-typing
scope: block
base: rule-strong-typing#n17166@v1:sha256:e70b010ba02c174efe18938d9ecfe4289ad5dd106190ff06adfa8ea0605bc65e
---
ts
// src/shared/core-types.ts
export const AGENT_PROVIDERS = ["claude", "codex", "antigravity", "openrouter", "custom"] as const  // REQUIRED: enumerate every variant once
export type AgentProvider = (typeof AGENT_PROVIDERS)[number]   // REQUIRED: named union derived from the list
export const APP_THEME_PREFERENCES = ["light", "dark", "system"] as const
export type AppThemePreference = (typeof APP_THEME_PREFERENCES)[number]
export const ATTACHMENT_KINDS = ["image", "file", "mention"] as const
export type AttachmentKind = (typeof ATTACHMENT_KINDS)[number]

// src/shared/commands/results/packages.ts
export const skillSearchSnapshotSchema = z.object({      // REQUIRED: the schema is the single owner of the shape
  query: z.string(),
  searchType: z.string(),
  skills: z.array(z.object({ id: z.string(), skillId: z.string(), name: z.string(), installs: z.number(), source: z.string() })),
  count: z.number(),
  duration_ms: z.number(),                                // OPTIONAL: snake_case field allowed at protocol boundary
})

// src/shared/types.ts
import type { z } from "zod"                              // REQUIRED: type-only, so no schema enters a bundle through a types module
import type { skillSearchSnapshotSchema } from "#shared/commands/results/packages.ts"

export type SkillSearchSnapshot = z.output<typeof skillSearchSnapshotSchema>   // REQUIRED: named export derived from the schema
export type SkillSearchResult = SkillSearchSnapshot["skills"][number]           // REQUIRED: nested type by name, derived, never restated
