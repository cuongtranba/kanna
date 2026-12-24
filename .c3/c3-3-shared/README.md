---
id: c3-3
c3-version: 4
c3-seal: 272f05bff15587a5cf11dcffbbeb958db16563bd364d49aa06dab7e78be85fbc
title: Shared
type: container
boundary: library
parent: c3-0
goal: Publish the wire protocol, core domain types, tool-call normalization, port and branding config that both client and server import — a thin seam that keeps the two containers honest.
---

# shared

## Goal

Publish the wire protocol, core domain types, tool-call normalization, port and branding config that both client and server import — a thin seam that keeps the two containers honest.

## Responsibilities

- Define domain types (projects, chats, turns, transcript entries, provider catalog).
- Define the WebSocket protocol envelope shared by client + server.
- Normalize tool-call shapes so every provider renders through one pipeline.
- Publish port helpers and branding constants.
- Provide pure USD token-cost math and model-price resolution used by the server providers.

## Components

| ID | Name | Category | Status | Goal Contribution |
| --- | --- | --- | --- | --- |
| c3-301 | types | foundation | active | Core domain types shared by client + server |
| c3-302 | protocol | foundation | active | WS envelope definitions |
| c3-303 | tools | foundation | active | Tool-call hydration pipeline |
| c3-304 | ports | foundation | active | Port constants + dev-port helpers |
| c3-305 | branding | foundation | active | Product name + data dir path helpers |
| c3-306 | share-shared | foundation | active | Tunnel share mode + session-share types |
| c3-307 | token-pricing | foundation | active | Pure USD token-cost math + model-price resolution |
| c3-310 | boards-domain | feature | active | Define the board domain — boards, columns, cards, fields, ranks — and the pure decisions about it that the server and the client must not be able to disagree on. |
| c3-311 | cron-domain | feature | active | Own the pure /cron command domain: grammar parsing with field-level validation errors and corrected suggestions, schedule parsing, schedule humanization, and the snapshot and tag types both client and server consume. |
| c3-312 | packages-shared | feature | active | Own the PackageKind union and the pure lock-file parsers both the server updater and the settings UI read, so the two cannot disagree about what is installed. |
| c3-313 | plugins-shared | feature | active | Own the pure plugin vocabulary both halves of Kanna must agree on: the manifest shape and its id rules, the installed-plugin settings record, the on-disk path layout, the bounded log ring, and the ambient declarations a plugin author codes against. |
| c3-314 | stacks-domain | feature | active | Own the pure stack-domain shapes and the activity fold that answers what is running across a stack right now. |
| c3-315 | genui-contract | feature | active | Define the generative UI contract once: the kanna-ui spec, the component and action catalog, dataset declarations, and the pure query engine both sides run. |
