---
target: rule-strong-typing
scope: block
base: rule-strong-typing#n17122@v1:sha256:06cc1611fb4eed5cf46d10160be41e5f040eb1110fc4367551eeebc059ad9a9d
---

| function handle(payload: any) { ... } | function handle(payload: ClientEnvelope) { ... } | Loses discriminated-union narrowing; tool-hydration switch cannot exhaustively check kinds |
