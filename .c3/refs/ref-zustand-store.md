---
id: ref-zustand-store
c3-version: 4
c3-seal: 81a98ad48643c031104879564aa21528b9e16eea320332334b968cbf72308132
title: Zustand Store Pattern
type: ref
goal: Client UI state lives in small Zustand stores scoped by concern (chat input, preferences, sidebar, terminal), persisted selectively via localStorage.
---

# zustand-store

## Goal

Client UI state lives in small Zustand stores scoped by concern (chat input, preferences, sidebar, terminal), persisted selectively via localStorage.

## Choice

One store per concern under src/client/stores/. Prefer selectors + shallow equality. Persist via zustand/middleware when state must survive reloads.

## Why

Lightweight, no Provider tree, easy to test. Aligns with server-pushed snapshots (server state arrives over the socket into its own stores, apart from UI-local state).

## How

| Guideline | Example |
| --- | --- |
| One concern per store file | chatInputStore, rightSidebarStore |
| Colocate a *.test.ts | chatInputStore.test.ts |
| Keep server-derived truth in the WS-fed stores only | kannaStateStore and chatStateStore, written by the socket subscriptions |
