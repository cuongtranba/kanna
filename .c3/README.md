---
id: c3-0
c3-version: 4
c3-seal: 144df0ed145da97982e580409a99d06c6a2894c4607fbeef373a1d2ba3dcf53c
title: Kanna
goal: 'Run coding agents from a browser on the user''s own machine: one local Bun server drives the Claude Agent SDK, the Codex app-server, OpenRouter models, custom Anthropic-compatible endpoints and Antigravity, saves every chat event to disk, and a React client shows each chat live.'
summary: Bun+React web app that drives Claude, Codex, OpenRouter, custom Anthropic-compatible and Antigravity agents over WebSocket, persisting chat state as append-only JSONL and rendering live transcripts with hydrated tool calls.
---

# Kanna

## Goal

Run coding agents from a browser on the user's own machine: one local Bun server drives the Claude Agent SDK, the Codex app-server, OpenRouter models, custom Anthropic-compatible endpoints and Antigravity, saves every chat event to disk, and a React client shows each chat live.

## Abstract Constraints

| Constraint | Rationale | Affected Containers |
| --- | --- | --- |
| Event sourcing for project and chat state; boards, settings and webhooks keep their own local files | Replayable history, crash-safe, debuggable audit trail | c3-2 |
| CQRS: write path (events) decoupled from read path (derived models) | UI subscribes to fast snapshots without touching the log | c3-1, c3-2 |
| Reactive WebSocket broadcasting of snapshots on every state change | Multiple tabs and agents stay consistent in real time | c3-1, c3-2 |
| Local-first: all user data under ~/.kanna/data, default bind is localhost | Zero server infra, user owns their data, safe by default | c3-2 |
| Provider-agnostic agent coordination (Claude Agent SDK, Codex App Server, Antigravity over ACP) | Per-turn provider/model/effort picks without forking transcript model | c3-1, c3-2 |
| Strong TypeScript typing — no any/untyped shapes at boundaries | Shared types guarantee client+server agree on protocol + events | c3-1, c3-2, c3-3 |

## Containers

| ID | Name | Boundary | Status | Responsibilities | Goal Contribution |
| --- | --- | --- | --- | --- | --- |
| c3-1 | Client | app | active | Render transcript, accept chat input, manage sidebar + settings, subscribe to WebSocket pushes | Provides the browser UX that makes the coding agents usable through a beautiful chat view |
| c3-2 | Server | service | active | Host HTTP+WS on localhost, drive agents, persist events, derive read models | Single-process local backend that coordinates providers and owns all state |
| c3-3 | Shared | library | active | Define protocol, types, tool normalization, ports, branding shared by client and server | Guarantees client + server agree on wire format and domain types |
