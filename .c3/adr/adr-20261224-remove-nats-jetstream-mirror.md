---
id: adr-20261224-remove-nats-jetstream-mirror
c3-seal: d47b3a32c74266e7a92f1b04d6ce4a669b044bf00894c9433a8a25de11004bcf
title: remove-nats-jetstream-mirror
type: adr
goal: Remove the optional NATS JetStream mirror, embedded and external, from the service bus, and keep the in-process bus that the inbox, notifications and the remote MCP event feed read.
status: done
date: "2026-12-24"
---

## Goal

Remove the optional NATS JetStream mirror, embedded and external, from the service bus, and keep the in-process bus that the inbox, notifications and the remote MCP event feed read.

## Context

c3-246 owned two things: the in-process bus with its EventStore tap, and an off-by-default mirror that republished every envelope to a JetStream stream, with a settings model, a write-only token, a downloaded and supervised nats-server child, a create-or-update reconcile, a status topic, a reset command and a Settings section. The mirror was about 2,400 production lines, two npm dependencies and one child-process kind for a feature nothing inside Kanna reads. The owner approved its removal. The inbox registry and the remote MCP runtime subscribe to the in-process bus only and are not affected.

## Decision

Delete the mirror, its settings section, the service-bus topic, the serviceBus.resetStore command, the Settings page section, the two @nats-io dependencies and the addMirror seam on the ServiceBus port, which had no other caller. createStoreBus now only builds the in-memory bus and sets the tap. A settings file that still carries a serviceBus section loads without a warning, because the loader ignores keys it does not know, and the section is dropped on the next write. A data dir keeps any nats folder an embedded server left behind; Kanna no longer reads or removes it. Keeping the seam for a future broker was rejected: an interface with no implementation is cost with no user.

## Affected Topology

| Entity | Type | Why affected | Evidence | Governance review |
| --- | --- | --- | --- | --- |
| c3-246 | component | Its goal, purpose and contract named the mirror, the embedded server and the reconcile | c3-246#n16081@v1:sha256:d32a1c1d8f7d75d04e7a4d3aed1f912771b64d86461b329239ad635a539a959c | The three refs it uses still govern the in-process bus; ref-side-effect-adapter now holds trivially because the component has no IO left |
| c3-234 | component | The process vitals row listed nats-server among the child kinds | c3-234#n15504@v1:sha256:41bc3e6e723e0c293fcbe18cf46edfc9abcb34d0805a3c6f24ba3d85a62bffcf | Text only; the kind list shrinks by one |

## Verification

| Check | Result |
| --- | --- |
| bun run test src/server/service-bus src/server/app-settings.test.ts src/server/process-vitals.test.ts | pass |
| bun run typecheck | no type errors |
| c3x check | ok, 0 issues |
