---
id: adr-20270102-react-render-gate
c3-seal: 7a92ee3fe966872fff8ce4ecc395e54196772a6425dfb9f73f9a1c616fb5bd2b
title: react-render-gate
type: adr
goal: 'Keep a chat tab from rendering regions that show nothing new: a component reads the slice of chat tab state it needs through a selector, and static gates plus browser render contracts fail a pull request that makes the sidebar, the chat header, earlier messages or the composer follow every streamed entry or keystroke.'
status: done
date: "2027-01-02"
---

## Goal

Keep a chat tab from rendering regions that show nothing new: a component reads the slice of chat tab state it needs through a selector, and static gates plus browser render contracts fail a pull request that makes the sidebar, the chat header, earlier messages or the composer follow every streamed entry or keystroke.

## Context

useKannaState returns one object of about 30 fields that is replaced on every chat update, and every consumer in a chat tab read it whole through a context. Measured on the production bundle, 15 streamed entries rendered the chat header 3,135 times and earlier messages 75 times, and the composer rendered about 200 times per entry because handleSend was rebuilt whenever the transcript changed. No lint rule, ratchet or test observed any of it.

## Decision

The chat tab publishes its state through createSelectableValue, a scoped zustand store, and consumers call useChatTabStateStore with a selector, so a component renders only when its slice changes. The chat header is its own memoized ChatTabNavbar, transcript rows read a stable set of row actions, the composer usage meter selects its own numbers in ComposerUsage, and handleSend reads the transcript at call time so it keeps one identity while entries stream.

Three layers hold it. Four Oxlint rules and two ast-grep rules reject the patterns at the line. Two check:arch ratchets pin React lint suppressions and store-writing effects. e2e/render-contracts.pw.ts counts React renders and DOM writes per region on the production bundle and runs on every pull request with no retry.

## Affected Topology

| Entity | Type | Why affected | Evidence | Governance review |
| --- | --- | --- | --- | --- |
| c3-112 | component | Owns the chat tab state a tab's components read, now by selector, and the render contracts that guard it | c3-112#n18002@v1:sha256:b3840d4650c5d43a916cdb1d7df08d11948186f1bac191c8bf0cf15a76b3d86a | ref-cqrs-read-models: components still render only snapshot projections |
| c3-236 | component | Owns two new ratchets: react-lint-suppressions and store-writing-effects | c3-236#n16300@v1:sha256:3a985afeeb7edc114e7282d6ef43babd9f538884c91aee3d7ab5ce8acc1858e6 | ref-side-effect-adapter: the ast-grep scan lives in budget-scan.adapter.ts |

## Enforcement Surfaces

| Surface | Behavior | Evidence |
| --- | --- | --- |
| bun run lint | Rejects setState in render, state derived in an effect, an inline context value and a component defined in render | lint.config.ts |
| bun run lint:usestate | Rejects a selector that builds a new array or object and a React hook imported under another name | rules/no-fresh-selector-result.yml, rules/no-react-hook-alias.yml |
| bun run check:arch | Fails when React lint suppressions or store-writing effects grow, or shrink without the pin | src/ops/architecture/budget.ts |
| Render contracts workflow | Fails a pull request when an unrelated region renders or writes DOM | e2e/render-contracts.pw.ts |

## Alternatives Considered

| Alternative | Rejected because |
| --- | --- |
| Adopt the eslint-react, you-might-not-need-an-effect or react-perf plugins | They key on useState, which the repo already bans, or report hundreds of findings that are not defects here |
| React Compiler | It does not stop a component that reads the whole state object from rendering when the object is replaced |
| Split useKannaState into several contexts | Every new field would need a new provider; a selector needs none |

## Verification

| Check | Result |
| --- | --- |
| bunx playwright test e2e/render-contracts.pw.ts (Chrome and WebKit) | Pass |
| bun run check, bun run check:arch, bun run lint:usestate | Pass |
| bun run test src/client/app src/client/lib src/client/components/chat-ui src/ops | Pass |
