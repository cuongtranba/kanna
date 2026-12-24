---
id: adr-20261224-remove-stacks
c3-seal: 84bd3df96ff77d571fd8ff8732cd5d9518a7cb873624e2b979b725688c4b02c8
title: remove-stacks
type: adr
goal: 'Remove the Stacks feature: the named group of projects, its pages, sidebar section, boards, instructions and shortcuts. Keep a chat able to work in several projects through its own bindings.'
status: done
date: "2026-12-24"
---

## Goal

Remove the Stacks feature: the named group of projects, its pages, sidebar section, boards, instructions and shortcuts. Keep a chat able to work in several projects through its own bindings.

## Context

A stack was a saved group of projects. It owned a record on the event log, a page, a sidebar section, a create and edit panel, its own boards, its own instruction layer, an activity rollup and three keyboard shortcuts. What makes a chat work in several repositories is not the stack but the bindings on the chat record, and adr-20260920-project-mentions already lets a user add a project to a running chat by typing `@project/<name>`. Board cards use the same bindings for their worktrees. The group added a second route to the same result.

## Decision

Delete the stack entity and everything that only serves it, on the server, in the shared contracts and in the client, and retire c3-122 and c3-314. c3-239 keeps the part that chats and boards still use and becomes chat-project-bindings.

The persisted field keeps its name, `stackBindings`, on the event, the snapshot and the wire, because chats recorded earlier carry it. The TypeScript names change to ProjectBinding, resolveBoundProjects and their relatives. `KANNA_STACK_MEMORY` also keeps its name so an existing setting still works.

Existing data: `stacks.jsonl` is no longer read and stays on disk; the stacks part of a snapshot is ignored and disappears at the next compaction. A chat recorded with a stackId loads, keeps its bindings and is listed under its own project. Boards owned by a stack stay in the board database, but no page opens them. This replaces the stack half of adr-20260904-project-stack-instructions; its project half stands.

## Affected Topology

| Entity | Type | Why affected | Evidence | Governance review |
| --- | --- | --- | --- | --- |
| c3-0 | system | N.A - named only to complete the top-down descent | c3-0#n1@v1:sha256:533930f3ab44e0288af3d70362ad58920bf69e1ac573c89db53a58c98b5bf487 | none |
| c3-1 | container | Loses the stacks UI component | c3-1#n17217@v2:sha256:948fe603f61dc036b5c596dc09fe3ce3f3d30dc90f024c85f3c82db2ccab679d | Membership row removed with the retire |
| c3-2 | container | N.A - named only to complete the top-down descent | c3-2#n17250@v2:sha256:cdbf6975e8a35b0d03558be6822dfae166482c24fb86b0433f60e8167f5c91e4 | none |
| c3-3 | container | Loses the stacks-domain component | c3-3#n17314@v2:sha256:a4d26868017c0ccffe2efe50944ef4211834660cca834c6e9f86dec6a88246fa | Membership row removed with the retire |
| c3-122 | component | Retired: its panels, page and command hook are deleted | c3-122#n13185@v1:sha256:cdbf6975e8a35b0d03558be6822dfae166482c24fb86b0433f60e8167f5c91e4 | none |
| c3-314 | component | Retired: the stack shapes and the activity fold are deleted | c3-314#n16647@v1:sha256:cdbf6975e8a35b0d03558be6822dfae166482c24fb86b0433f60e8167f5c91e4 | none |
| c3-239 | component | Loses the stack record, commands and instruction layer; keeps the chat bindings and their resolvers | c3-239#n15540@v1:sha256:9ed4a1ceb0ffbd151201ccc7be3733469945683d0d7b85255850c6e98ffd79ff | Purpose, Contract and flows corrected; renamed chat-project-bindings |
| c3-104 | component | The page route table loses the stack routes | c3-104#n12553@v1:sha256:c0132d0534dfd89540a627998671a0aa650b721457a8cbc9d9d8a131bcbf13b7 | Contract row corrected |
| c3-112 | component | The workspace page is no longer mounted for stack boards | c3-112#n12720@v1:sha256:b881d32a6c08bef69a4bbb4d1a507401633f6f82285ee6884061bedff9c4b8a4 | Contract row corrected |
| c3-119 | component | Boards have one owner kind in the UI, a project | c3-119#n13080@v1:sha256:f24889e513973099e614e7b32cbd9db1d1e49627610bb36594ba12ab72fe9cf2 | Two Contract rows corrected |
| c3-226 | component | Tool contracts named the stack as the source of extra roots | c3-226#n14772@v1:sha256:38bd1df872b83c6899e2b26aff73a7fd49d4ae7f01dbe78e58d96ce4fa1f43e9 | Two Contract rows reworded, behaviour unchanged |
| c3-232 | component | Tracker sync named a stack board | c3-232#n15168@v1:sha256:a673cb97baf39ada9860d130f79496b817843a589c5e2fdf8ba33a267f0facd2 | Contract row reworded, behaviour unchanged |

## Alternatives Considered

| Alternative | Rejected because |
| --- | --- |
| Hide the sidebar section and keep the server half | It leaves an unreachable record type, board owner and instruction layer to maintain |
| Remove chat bindings as well | Board-card worktrees and project mentions depend on them |
| Rename the persisted stackBindings field | It needs an event migration and gains nothing a user can see |

## Risks

| Risk | Mitigation | Verification |
| --- | --- | --- |
| A chat started from a stack disappears | Listing uses the chat's own project and ignores stackId | bun run test src/server/event-store.chat-bindings.test.ts |
| A chat over several projects loses its other roots | The resolvers and the spawn path are unchanged apart from names | bun run test src/server/agent.bound-projects-spawn.test.ts |

## Verification

| Check | Result |
| --- | --- |
| bun run check | pass |
| bun run check:arch | pass |
| bun run test | pass |
| c3x check | no error, no stale code anchor |
