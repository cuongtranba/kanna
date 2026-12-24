---
id: ref-event-sourcing
c3-version: 4
c3-seal: fe30add760566942d5dc8d24f8e84f7e47f6e58e7aac32362567c588c411094d
title: Event Sourcing
type: ref
goal: Every state mutation is first captured as an immutable event appended to a JSONL log; system state is derived by replay + periodic snapshot compaction.
---

# event-sourcing

## Goal

Every state mutation is first captured as an immutable event appended to a JSONL log; system state is derived by replay + periodic snapshot compaction.

## Choice

Append-only JSONL event logs under ~/.kanna/data (projects, chats, queued-messages, turns, schedules, tool-requests, chat-tasks and others), one transcript log per chat, plus a compacted snapshot.json. Chat state uses no database. Implemented by src/server/event-store.ts, src/server/events.ts and src/server/event-logs.ts.

## Why

Zero-infra (no DB), crash-safe, human-inspectable, replayable for bug triage. Snapshots keep cold-start fast; replay tail handles recent events. Natural fit for a local-first single-user tool.

## How

| Guideline | Example |
| --- | --- |
| Mutations always emit an event first, derivations follow | agent-coordinator appends turn events; read-models react |
| Events are append-only; never rewrite history | use new events for corrections, never edit log |
| Compact at startup when the replayed logs total 2 MB or more, or a project deletion was replayed | snapshot.json written, then the logs are emptied |
