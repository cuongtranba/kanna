---
id: adr-20261224-single-source-lint-ceilings-and-rule-twins
c3-seal: a22b27aa48b52857ad16ca9c97ac1641132f0e3cf2f7f5c00f8fc1ba26649292
title: single-source-lint-ceilings-and-rule-twins
type: adr
goal: Give each of two lint decisions one owner. The four complexity ceilings (complexity, max-params, max-depth, max-nested-callbacks) are defined once in LINT_LIMIT_PINS and lint.config.ts derives its rules from them, and each ast-grep rule is one tsx file that sgconfig.yml also applies to .ts files, replacing nine copied -ts twins. The module-mock ban loses its empty legacy list.
status: done
date: "2026-12-24"
---

## Goal

Give each of two lint decisions one owner. The four complexity ceilings (complexity, max-params, max-depth, max-nested-callbacks) are defined once in LINT_LIMIT_PINS and lint.config.ts derives its rules from them, and each ast-grep rule is one tsx file that sgconfig.yml also applies to .ts files, replacing nine copied -ts twins. The module-mock ban loses its empty legacy list.

## Context

lint.config.ts held COMPLEXITY_CEILINGS and src/ops/architecture/budget.ts held the same four numbers in LINT_LIMIT_PINS; checkLintLimits, readLintLimits and four BudgetBreach kinds existed only to fail the build when the two copies disagreed. Nine of the rules in rules/ had a -ts twin that differed only in id and language, each with a copied fixture file and snapshot, and a safe-list edit had to be made in both. src/ops/testing/module-mock-guard.test.ts kept a LEGACY_MODULE_MOCKS set that has been empty since the last module mock was converted, plus a test that looped over it and asserted nothing.

## Decision

LINT_LIMIT_PINS in budget.ts is the single definition; lint.config.ts maps it into the eslint-js rules, so the ceilings cannot disagree and the equality check, its scan reader and its four breach kinds are deleted. bun run lint:limits still proves each ceiling is tight. sgconfig.yml sets languageGlobs tsx to "*.ts", the mechanism the ast-grep documentation names for rule reuse between TypeScript and TSX, and the nine -ts rule files, fixtures and snapshots are deleted. The module-mock guard drops the empty legacy list, so the ban has no exemption.

## Affected Topology

| Entity | Type | Why affected | Evidence | Governance review |
| --- | --- | --- | --- | --- |
| c3-0 | system | N.A - named only to complete the top-down descent | c3-0#n3@v1:sha256:c9f10a833b3e499d1329f9637c65ac8e7c7b9f78b6210e91ff3f44b8d31e38bc | none |
| c3-2 | container | N.A - named only to complete the top-down descent | c3-2#n13360@v1:sha256:87984e312939cc03eed326c220cafc5c1bc82c40e789678100477a162a4901ce | none |
| c3-236 | component | The LINT\_LIMIT\_PINS contract row changes from an equality check against lint.config.ts to the single definition that lint.config.ts derives from | c3-236#n15393@v1:sha256:0342b90b1f1eb298313c3b4258febb0eacbcb8811e773327a9e21b8f7dd356a0 | Contract row rewritten; eval claim reworded |

## Compliance Rules

| Rule | Why required | Evidence | Action |
| --- | --- | --- | --- |
| rule-colocated-bun-test | Its module-mock row described a shrinking legacy list that no longer exists | rule-colocated-bun-test#n17065@v1:sha256:3dfc36b42a746251576a0d0bc28821c33d5240c994b6e6b9fbc113be76602bfe | update-rule |

## Alternatives Considered

| Alternative | Rejected because |
| --- | --- |
| Keep COMPLEXITY_CEILINGS in lint.config.ts and import it into budget.ts | The pins carry the issue and rationale for each ceiling, and ksep-guard and the skills already point pin edits at budget.ts |
| Generate the -ts twins with a script and check they are current | ast-grep supports the reuse natively through languageGlobs, so a generator and its freshness check would be code with no decision to own |

## Risks

| Risk | Mitigation | Verification |
| --- | --- | --- |
| The TSX parser reads a .ts file differently and a rule misses a violation | Old and new configurations were run over every .ts file with the file scopes removed, and over planted violations of all nine rules | 1129 identical findings on the tree, 55 identical findings on the planted file, no new ERROR nodes |
| A tsx-only rule now reads .ts files under src/client | no-inline-tint-pairing can now fire in a .ts file, which is the rule's intent; the jsx rules cannot match without JSX | bun run lint:usestate is clean |

## Verification

| Check | Result |
| --- | --- |
| bun run lint:usestate and bunx ast-grep test | clean; 12 rule suites pass |
| bun run lint with each pin lowered by one | every one of the four rules reports a violation |
| bun run lint:limits and bun run check:arch | All 4 lint ceilings are tight; pass |
