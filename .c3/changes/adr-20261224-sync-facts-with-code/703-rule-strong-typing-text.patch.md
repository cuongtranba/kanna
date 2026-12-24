---
target: rule-strong-typing
scope: block
base: rule-strong-typing#n17115@v1:sha256:ab9d03265e99a9527350c213d779cbb270675fd943f331a80652bf0b80e692f8
---

All boundary types must be named exports (interface or discriminated union) declared in `src/shared/**` or the owning module — never `any`, never an untyped inline object, never a `Record<string, unknown>` (JSON is `JsonValue` or `JsonObject` from `src/shared/json.ts`).
