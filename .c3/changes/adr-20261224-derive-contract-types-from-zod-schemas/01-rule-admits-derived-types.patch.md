---
target: rule-strong-typing
scope: block
base: rule-strong-typing#n17164@v1:sha256:8d0227797b6df0967dcf4be7fe55e37e6e19feab8bdcbeedee6848989bbc5abf
---
All boundary types must be named exports declared in `src/shared/**` or the owning module — never `any`, never an untyped inline object, never a `Record<string, unknown>` (JSON is `JsonValue` or `JsonObject` from `src/shared/json.ts`). A boundary type that has a zod schema is derived from it (`export type X = z.output<typeof xSchema>`, the schema imported with `import type`); an interface hand-written beside its schema is a violation. A type with no schema is an interface or a discriminated union.
