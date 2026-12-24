---
id: rule-strong-typing
c3-seal: 4b89a3d2413c97a5efb20c08220559a21633a12c3332539a87eb3d7e9f9eec4e
title: strong-typing
type: rule
goal: All values crossing a Kanna boundary (client↔server WebSocket envelopes, JSONL events↔read-models, provider adapter↔agent coordinator, shared module exports) must have a named TypeScript type. No `any`, no `unknown` in any position, no untyped object literals at boundaries. This is a project-wide standard for every package in `src/`.
---

# strong-typing

## Goal

All values crossing a Kanna boundary (client↔server WebSocket envelopes, JSONL events↔read-models, provider adapter↔agent coordinator, shared module exports) must have a named TypeScript type. No `any`, no `unknown` in any position, no untyped object literals at boundaries. This is a project-wide standard for every package in `src/`.

## Rule

All boundary types must be named exports declared in `src/shared/**` or the owning module — never `any`, never an untyped inline object, never a `Record<string, unknown>` (JSON is `JsonValue` or `JsonObject` from `src/shared/json.ts`). A boundary type that has a zod schema is derived from it (`export type X = z.output<typeof xSchema>`, the schema imported with `import type`); an interface hand-written beside its schema is a violation. A type with no schema is an interface or a discriminated union.

## Golden Example

```ts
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
```

Files: `src/shared/core-types.ts`, `src/shared/types.ts`

## Not This

| Anti-Pattern | Correct | Why Wrong Here |
| --- | --- | --- |
| function handle(payload: any) { ... } | function handle(payload: ClientEnvelope) { ... } | Loses discriminated-union narrowing; tool-hydration switch cannot exhaustively check kinds |
| const event = JSON.parse(line) as Record<string, unknown> | Parse into a named StoreEvent union via runtime guard | Read-model projection compiles but crashes when shape drifts |
| interface Foo { data: object } | interface Foo { data: SkillSearchResult } | object accepts anything; refactors do not catch field renames |
| const result: { ok: boolean; data?: any } = ... | Declare interface Result { ok: boolean; data?: SkillSearchResult } and export | Inline object types do not survive cross-file refactors |

## Scope

**Applies to:**

- `src/shared/**/*.ts` — wire protocol, shared domain types
- `src/server/events.ts`, `src/server/read-models.ts`, `src/server/agent-coordinator.ts`, `src/server/codex-app-server.ts`, `src/server/provider-catalog.ts`, `src/server/process-utils.adapter.ts`, `src/server/update-manager.ts`, `src/server/cloudflare-tunnel/**/*.ts`
- `src/client/app/socket.ts`, `src/client/components/messages/**/*.tsx`, `src/client/components/ui/**/*.tsx`, `src/client/stores/**/*.ts`

**Does NOT apply to:**

- Test files using `as unknown as <T>` for fixture narrowing (allowed only inside `*.test.ts(x)` and only at the assertion site)
- Third-party untyped JSON crossing the boundary once — must be narrowed into a named type before any internal consumer sees it

## Override

To deviate:

1. Document in an ADR `Compliance Rules` row with action `override` and a repo-specific reason
2. Cite rule-strong-typing
3. Name the exact symbol or file scope of the deviation
4. Add a runtime narrowing guard at the boundary so downstream code still sees a named type
