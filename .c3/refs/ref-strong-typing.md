---
id: ref-strong-typing
c3-version: 4
c3-seal: 7db83122d586237088321b80add7f1438cf8ee72e126c3b8f410695826a54b77
title: Strong Typing Policy
type: ref
goal: No any / untyped shapes at boundaries — everything that crosses client↔server, provider↔coordinator, or log↔read-model is a named type in src/shared or the owning module.
---

# strong-typing

## Goal

No any / untyped shapes at boundaries — everything that crosses client↔server, provider↔coordinator, or log↔read-model is a named type in src/shared or the owning module.

## Choice

TypeScript strict mode; shared types in src/shared/types.ts; protocol envelopes in src/shared/protocol.ts; events in src/server/events.ts.

## Why

Refactors stay safe, tool hydration logic can exhaustively switch on kinds, and client/server drift is caught at build time (bun run check).

## How

| Guideline | Example |
| --- | --- |
| Discriminated unions over flags | TranscriptEntry kinds |
| Shared types win over local duplicates | import from shared/types.ts |
| bun run check must stay green | vp check type diagnostics + vite build |
