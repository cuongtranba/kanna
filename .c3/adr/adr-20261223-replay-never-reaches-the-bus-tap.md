---
id: adr-20261223-replay-never-reaches-the-bus-tap
c3-seal: 0be1ecae5fa5b63893d09e5bfa7411b6c38271d40e09cb0230273d73420d235c
title: replay-never-reaches-the-bus-tap
type: adr
goal: Make the EventStore itself keep boot replay away from the service bus tap, so that a subscriber never receives old history whatever order the server attaches the tap and replays the logs in.
status: done
date: "2026-12-23"
---

## Goal

Make the EventStore itself keep boot replay away from the service bus tap, so that a subscriber never receives old history whatever order the server attaches the tap and replays the logs in.

## Context

`EventStore.applyEvent` folded an event and then called the tap, for a replayed event as well as for a committed one. Replay was silent only because `createApplicationServices` attached the tap after `store.initialize` resolved. The test named as the guard attached its tap after the replay too, so it passed whatever the store or the server did, and moving `createStoreBus` above `store.initialize` turned no test red.

## Decision

The store folds a replayed event through `foldEvent`, which updates state and drops the caches of a deleted chat, and only `applyEvent`, the path of a committed event, calls the tap. The rule then lives in the module that knows which events are old, instead of in a call order that every boot path has to keep. The boot order in `server.ts` stays as it is and no longer carries the guarantee. A tap now hears a chat deletion after the caches of that chat are dropped rather than just before; no subscriber reads them.

## Affected Topology

| Entity | Type | Why affected | Evidence | Governance review |
| --- | --- | --- | --- | --- |
| c3-0 | system | N.A - named only to complete the top-down descent | c3-0#n3@v1:sha256:c9f10a833b3e499d1329f9637c65ac8e7c7b9f78b6210e91ff3f44b8d31e38bc | none |
| c3-2 | container | N.A - named only to complete the top-down descent | c3-2#n13382@v1:sha256:87984e312939cc03eed326c220cafc5c1bc82c40e789678100477a162a4901ce | none |
| c3-246 | component | The replay guarantee moves from the attach order to the store, so three rows that credit the order change | c3-246#n15881@v1:sha256:ae6750e8f8b5d92d8f5c7e80fe294758c1c4da3bbd6f37ab666eea2ba5ad7e07 | Runtime, ref-event-sourcing and replay risk rows corrected |

## Alternatives Considered

| Alternative | Rejected because |
| --- | --- |
| Keep the order in server.ts and test it by booting twice | Every subscriber attaches after initialize, so a second boot shows no published history even when the tap is attached too early |
| Refuse to attach a tap before initialize resolves | It adds an error for a boot path to handle where the store can simply not publish what it replays |

## Verification

| Check | Result |
| --- | --- |
| bun run test src/server/service-bus/event-store-tap.test.ts | pass; red when replay goes through applyEvent |
| bun run typecheck | pass |
