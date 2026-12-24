---
target: rule-strong-typing
scope: block
base: rule-strong-typing#n17117@v1:sha256:f7dbaeda4ff6b795a0a8cb79122218fad0128edf91728185223ab63b1fe32a5a
---

ts
// src/shared/core-types.ts
export const AGENT_PROVIDERS = ["claude", "codex", "antigravity", "openrouter", "custom"] as const  // REQUIRED: enumerate every variant once
export type AgentProvider = (typeof AGENT_PROVIDERS)[number]   // REQUIRED: named union derived from the list
export const APP_THEME_PREFERENCES = ["light", "dark", "system"] as const
export type AppThemePreference = (typeof APP_THEME_PREFERENCES)[number]
export const ATTACHMENT_KINDS = ["image", "file", "mention"] as const
export type AttachmentKind = (typeof ATTACHMENT_KINDS)[number]

// src/shared/types.ts
export interface SkillSearchResult {                     // REQUIRED: named interface, exported
  id: string                                              // REQUIRED: every field typed
  skillId: string
  name: string
  installs: number
  source: string
}

export interface SkillSearchSnapshot {                    // REQUIRED: named interface for boundary value
  query: string
  searchType: string
  skills: SkillSearchResult[]                            // REQUIRED: nested type by name, not inline
  count: number
  duration_ms: number                                     // OPTIONAL: snake_case field allowed at protocol boundary
}
