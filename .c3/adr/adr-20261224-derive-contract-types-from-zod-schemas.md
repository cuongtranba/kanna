---
id: adr-20261224-derive-contract-types-from-zod-schemas
c3-seal: 60ea458aed5d90cecf6b059fb012e845774a1bf0cdc313f7781f5679a6a0434a
title: derive-contract-types-from-zod-schemas
type: adr
goal: Make the zod schema the single owner of every shared contract that has one. The TypeScript type of such a contract is derived from the schema with z.output, and the hand-written interface that mirrored the schema, together with the assertParity call that tied the two, is deleted. This reverses the earlier convention of interface plus schema plus assertParity, with the owner's approval.
status: done
date: "2026-12-24"
---

## Goal

Make the zod schema the single owner of every shared contract that has one. The TypeScript type of such a contract is derived from the schema with z.output, and the hand-written interface that mirrored the schema, together with the assertParity call that tied the two, is deleted. This reverses the earlier convention of interface plus schema plus assertParity, with the owner's approval.

## Context

A contract that crosses the WebSocket or the settings file was written three times: a zod schema that the server enforces, a hand-written interface in a types module, and an assertParity call that failed compilation when the two disagreed. There were 140 such calls in 32 files under src/shared. Every new field meant two edits that the third line only checked, which is the restated-contract defect that A Philosophy of Software Design names change amplification. adr-20261020-command-registry-single-source-of-truth already made the schema the type source for a command result that had no prior type; it kept assertParity for a type that already existed. rule-strong-typing showed a hand-written SkillSearchSnapshot interface as its golden example.

## Decision

Where an interface mirrors a schema, the schema stays and the types module declares export type X = z.output of typeof xSchema. The types module reaches the schema through import type, so no schema enters the client bundle through a module that used to be type-only; bun run check:bundle reports the same gzip bytes before and after. A nested named type is derived from its own schema, or by indexed access from its derived parent, so no hand-written shape is left untied. A pair is converted only when the derived type is identical to the hand-written one, readonly modifiers included, which is proven by comparing every exported type of each touched module against its origin/main text. assertParity remains for the pairs where the schema cannot express the declared type exactly and for the two codex-error-classification checks that compare two derived types. No schema accepts or rejects a different input. The work lands in three pull requests: command results, the feature contracts, then the lenient decoders.

## Affected Topology

| Entity | Type | Why affected | Evidence | Governance review |
| --- | --- | --- | --- | --- |
| c3-0 | system | N.A - named only to complete the top-down descent | c3-0#n3@v1:sha256:5a5a3f2537f84a7b219a0894ea28a714322ae36ef90bcf1963d8ff838d69c0c6 | none |
| c3-3 | container | N.A - named only to complete the top-down descent | c3-3#n16329@v1:sha256:14758c535c5f7fc755f25004ead7b6d64058321bc3599252e111f640e63dc53e | none |
| c3-302 | component | The result schemas under src/shared/commands/results become the owners of the board, package, skill, terminal and import result types; the envelope contract itself is unchanged | c3-302#n16404@v1:sha256:88d53b7a050954ddb380e6adfef21e5efaa34f3cf222c23c8403724a4b4ae7e2 | rule-strong-typing: every boundary type stays a named export |
| c3-301 | component | src/shared/types.ts and src/shared/protocol.ts declare the skill, terminal and import result types as z.output aliases instead of interfaces | c3-301#n16355@v1:sha256:f052cf0299d7d5dbfada18fbbf1a7e952442b4016787c6c30723382112309b38 | rule-strong-typing: every boundary type stays a named export |

## Compliance Refs

| Ref | Why required | Evidence | Action |
| --- | --- | --- | --- |
| ref-strong-typing | The derived aliases are the named boundary types this ref requires; no any, cast or untyped shape is introduced | ref-strong-typing#n17079@v1:sha256:390cd8fee6d22c17530c1b9551d02cbd40ea33c56574b7ebc313f21961a707af | comply |
| ref-ws-subscription | N.A - no subscription topic, snapshot push or envelope changes shape; only the declaration form of result types changes | ref-ws-subscription#n17105@v1:sha256:856dbc5b26887801a91ee1acf2a59bd940bd7592ddaa57b46a8689de86dd07cc | N.A - no subscription behaviour is touched |

## Compliance Rules

| Rule | Why required | Evidence | Action |
| --- | --- | --- | --- |
| rule-strong-typing | Its Rule sentence named interface or discriminated union as the only forms of a boundary type and its golden example was a hand-written interface that now derives from a schema | rule-strong-typing#n17195@v1:sha256:bd4cf269a9bc715a7292d222ca12ac1066ca91b939cb3e517811f4eebd55a163 | update-rule: the Rule sentence admits a type derived from the owning zod schema and forbids a hand-written twin; the golden example shows the derived form |

## Alternatives Considered

| Alternative | Rejected because |
| --- | --- |
| Keep interface plus schema plus assertParity | Every field is edited twice and 140 parity lines exist only to check the copy; the audit behind kanna-design counted the same rule restated in several places as the largest defect class in this repo |
| Move each type into its schema module and import it from there | Hundreds of client imports would point at modules that hold runtime zod schemas, and one missing type modifier would pull a schema into the first-load bundle |
| Add readonly to a schema so a readonly interface can be derived | z.object readonly freezes the parsed value at runtime, which changes behaviour; those pairs keep assertParity instead |

## Verification

| Check | Result |
| --- | --- |
| bun run typecheck | passes |
| Identity check: each exported type of every touched module compared with its origin/main text, readonly preserved | identical for all of them |
| bun run build:client then bun run check:bundle | 613306 gzip bytes before and after |
| bun run test src/shared/commands src/shared/boards src/shared/packages src/server/boards src/server/remote-mcp src/ops | passes |
| bun run check:arch | passes with no pin change |
