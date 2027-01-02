---
target: c3-236
scope: block
base: c3-236#n16300@v1:sha256:760a05812ccc1f17d67b6c18f7a7df2d30abbec99bd1e862b00d76aa7b1318a2
---
| COUNT\_BUDGETS | IN | Exact ratchet with PATTERN_BUDGETS semantics over three concept-level populations a line regex cannot count: leaked-protocol-literals (an env-var name, HTTP route, bus subject or storage key hard-coded in two or more production modules), code-clones (maximal runs of duplicated 8-line windows, whitespace-normalized, structural lines skipped) and store-writing-effects (client files with an effect whose body writes a store or calls a setter, found by an ast-grep rule). | Production sources only; src/ops/architecture is excluded from the literal scan because it quotes the families. Literals and clones are measured by the pure duplication.ts with no dependency; store-writing effects by an ast-grep scan in budget-scan.adapter.ts. | src/ops/architecture/duplication.ts |
