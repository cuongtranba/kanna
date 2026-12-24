---
id: c3-304
c3-version: 4
c3-seal: 8ec72e5078a0c9d25b66d77fbec2a87cded6d88a4ec2e0b34606faa9eff448c4
title: ports
type: component
category: foundation
parent: c3-3
goal: Centralize default ports and dev-mode port offsets (Vite client + Bun backend).
uses:
    - ref-strong-typing
    - rule-strong-typing
---

# ports

## Goal

Centralize default ports and dev-mode port offsets (Vite client + Bun backend).

## Parent Fit

| Field | Value |
| --- | --- |
| Container | c3-3 (shared) |
| Parent Goal Slice | "Centralize default ports and dev-mode offsets used by client + server" |
| Category | foundation |
| Lifecycle | Static constants module |
| Replaceability | Replaceable provided constant names preserved |

## Purpose

Exports the canonical default ports and dev-mode offsets used by the CLI, Bun server, and Vite client. Non-goals: socket transport, runtime port discovery.

## Foundational Flow

| Aspect | Detail | Reference |
| --- | --- | --- |
| Precondition | TypeScript strict mode | c3-3 |
| Input — share flags | dev-ports.ts reads the share flag helpers from share.ts; ports.ts imports nothing | c3-306 |
| Internal state | None | c3-304 |
| Initialization | Imported by CLI/server/client on demand | c3-201 |

## Business Flow

| Aspect | Detail | Reference |
| --- | --- | --- |
| Outcome | CLI, server, client agree on port defaults | c3-2 |
| Primary path | Consumer reads PROD_SERVER_PORT or DEV_CLIENT_PORT | c3-201 |
| Alternate — flag override | The --port CLI flag replaces PROD_SERVER_PORT; the server reads no port env var | c3-201 |
| Alternate — dev | Vite serves on DEV_CLIENT_PORT and proxies to that port plus one, or to KANNA_DEV_BACKEND_PORT when set | c3-101 |

## Governance

| Reference | Type | Governs | Precedence | Notes |
| --- | --- | --- | --- | --- |
| ref-strong-typing | ref | Typed numeric constants | must follow | No magic literals |
| rule-strong-typing | rule | Compliance target added by c3x wire; refine what must be reviewed or complied with before handoff. | wired compliance target beats uncited local prose | Added by c3x wire for explicit compliance review. |

## Contract

| Surface | Direction | Contract | Boundary | Evidence |
| --- | --- | --- | --- | --- |
| Port constants | OUT | PROD_SERVER_PORT (3210) and DEV_CLIENT_PORT (5174) | c3-202 | src/shared/ports.ts |
| Dev arg parser | OUT | parseDevArgs resolves the client port, the server port (client port plus one), share mode, backend target host and allowed hosts | c3-101 | src/shared/dev-ports.ts |

## Change Safety

| Risk | Trigger | Detection | Required Verification |
| --- | --- | --- | --- |
| Drift between client + server | Constant edit on one side only | dev hot-reload fails | bun run check against src/shared/ports.ts |
| Dev offset collision | Offset changed without doc update | Two services compete for port | Manual bun run dev smoke + grep vite.config.ts for port wiring |

## Derived Materials

| Material | Must derive from | Allowed variance | Evidence |
| --- | --- | --- | --- |
| src/shared/ports.ts | c3-304 Contract | Port detail | src/shared/ports.ts |
