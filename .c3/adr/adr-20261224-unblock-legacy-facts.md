---
id: adr-20261224-unblock-legacy-facts
c3-seal: 9072da45c25bf4417727d51572bb615d4543032e073917c63154403bf909bc31
title: unblock-legacy-facts
type: adr
goal: Make the eleven facts whose sections their canvas never declared patchable again, and correct the claims in them that the code contradicts.
status: accepted
date: "2026-12-24"
---

## Goal

Make the eleven facts whose sections their canvas never declared patchable again, and correct the claims in them that the code contradicts.

## Context

The apply gate validates the whole merged body, so it refuses every patch to a fact that carries a section its canvas does not declare, while the check command tolerates the same section. Nine refs carry Not This, Scope, Override and Cited By. In eight of them the first two and the last are template text nobody filled in, such as a row of dots and a component id with its digits missing; only ref-colocated-bun-test has real content there. c3-237 carries Key Invariants and Files, and c3-312 carries Files and Key Types, all with real content. adr-20261224-sync-facts-with-code could therefore correct the other facts but not ten of these, which kept naming modules, read models and message types that do not exist.

## Decision

Delete the four undeclared sections from the nine refs, headings included, and move the real content of ref-colocated-bun-test into its Choice and Why sections. The override steps are the same in every ref and only restate that a deviation needs an ADR, so nothing is lost, and the reverse graph already lists who cites a ref. Declaring the names instead would have made template text part of the contract. For the two components, declare Key Invariants, Files and Key Types as optional text sections, ordered last, as adr-20260810-component-implementation-notes did for the same gate. That ADR found that no patch could remove a heading; the current c3x cites headings as blocks, so an empty body now deletes one. The gate checks each deletion on its own, so a half-deleted section still fails; the four names were declared in a ref canvas while the unit applied and that override was removed afterwards, which leaves the built-in ref canvas in force. The same unit then corrects the claims.

## Affected Topology

| Entity | Type | Why affected | Evidence | Governance review |
| --- | --- | --- | --- | --- |
| ref-colocated-bun-test | N.A - ref standard | The live-test row named a skip helper the live test does not use | ref-colocated-bun-test#n16724@v1:sha256:b5d26b52fd292884cbd6652464f4fc9246bc16da39e167ea6749f8c08e3b4900 | Text only; the pattern it sets is unchanged |
| ref-cqrs-read-models | N.A - ref standard | Rows named three read models that do not exist and called every push a diff | ref-cqrs-read-models#n16757@v1:sha256:57e805918677ce0879020cb3511745af4014eb16b3440bd831d617b9cf5112e4 | Text only; the pattern it sets is unchanged |
| ref-event-sourcing | N.A - ref standard | The log list and the compaction rule were incomplete | ref-event-sourcing#n16784@v1:sha256:167e6cb28497074823ccd46e50facdb7629367614891267d31cd0c9e37eaf65a | Text only; the pattern it sets is unchanged |
| ref-local-first-data | N.A - ref standard | Rows named paths.ts as the owner of data paths and said the password gates every surface | ref-local-first-data#n16815@v1:sha256:6b71d8a9c2f48d47b9acda0a867f9936d76727141dc2efbbdfead90101e7fd49 | Text only; the pattern it sets is unchanged |
| ref-provider-adapter | N.A - ref standard | Rows left out Antigravity and named the wrong transcript type module | ref-provider-adapter#n16848@v1:sha256:6c354267518fab769e6ba895dc71c3d27f8216ea10e1cb84a52a488e8ff7e972 | Text only; the pattern it sets is unchanged |
| ref-tool-hydration | N.A - ref standard | Rows put every provider in shared/tools.ts and gave hydration the icons | ref-tool-hydration#n16952@v1:sha256:376e5fee261bd3b463633f19523020439854d9bd11ddc28ff5cffe12d8ed485e | Text only; the pattern it sets is unchanged |
| ref-ws-subscription | N.A - ref standard | Rows named two envelope unions that do not exist and denied the chat.ops deltas | ref-ws-subscription#n16993@v1:sha256:6bbb0bcea0c1568242ad57e03c3037a8a44e9d76c17a8be68c084e8bb29d804e | Text only; the pattern it sets is unchanged |
| ref-zustand-store | N.A - ref standard | A rule said server state never lives in a store; two socket-fed stores hold it | ref-zustand-store#n17022@v1:sha256:a85250f22df2cc5782b4e86c37c3af5e0846de9fda49e7a3840006a69795f795 | Text only; the pattern it sets is unchanged |
| ref-strong-typing | N.A - ref standard | Carried the same unfilled template sections | ref-strong-typing#n16930@v1:sha256:dc757a5a59c0fd964c4c8e647e6b7f0eef8b3f35dba812703667610ebb319ecf | Text only; the pattern it sets is unchanged |
| c3-237 | component | Rows described the checkers and the snapshot push wrongly | c3-237#n15428@v1:sha256:5a3921425610b1f645ff3dc0bdd9c5694782fbef086f0fd363bac6a3aa19cd2c | Text only; the refs and rules it cites still govern it |
| c3-312 | component | Rows described the parsers and the number of package kinds wrongly | c3-312#n16584@v1:sha256:e6dcec757360b6ad3728976d1b920de8768e1105a9adcf4de7799938eb988cc6 | Text only; the refs and rules it cites still govern it |

## Verification

| Check | Result |
| --- | --- |
| c3x change apply --dry-run adr-20261224-unblock-legacy-facts | every patch would apply |
| c3x check | ok, 0 issues |
