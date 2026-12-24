---
id: ref-cqrs-read-models
c3-version: 4
c3-seal: 810c40394b6308fd57330d2204b4ad5df51715b034c13ebd9824ae0b02fc35cb
title: CQRS Read Models
type: ref
goal: Separate write path (event log) from read path (derived views) so subscribers consume fast snapshots without replaying the log.
---

# cqrs-read-models

## Goal

Separate write path (event log) from read path (derived views) so subscribers consume fast snapshots without replaying the log.

## Choice

read-models.ts projects events into sidebar / chat / project views; ws-router broadcasts those views to subscribers on every state change.

## Why

Keeps UI render paths off the log; allows per-view memoization; lets derived shapes evolve without touching event schema.

## How

| Guideline | Example |
| --- | --- |
| One read model per UI concern | deriveSidebarData, deriveChatSnapshot, deriveLocalProjectsSnapshot |
| Pure projections — no I/O from derivation | read-models.ts functions take their time as nowMs, which defaults to Date.now() |
| Broadcast on change, not on request | ws-router sends chat.ops deltas on the chat topic and fresh snapshots on the others |
