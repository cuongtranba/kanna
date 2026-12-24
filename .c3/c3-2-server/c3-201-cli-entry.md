---
id: c3-201
c3-version: 4
c3-seal: d6dfe419f7ec7200634795167aff7e16ca5bd193e114dc50c6935016375fdc09
title: cli-entry
type: component
category: foundation
parent: c3-2
goal: Parse CLI flags, supervise the Bun server process, install a newer version at start, and open the browser.
uses:
    - ref-local-first-data
---

# cli-entry

## Goal

Parse CLI flags, supervise the Bun server process, install a newer version at start, and open the browser.

## Parent Fit

| Field | Value |
| --- | --- |
| Container | c3-2 (server) |
| Parent Goal Slice | "Boot the local Bun server, supervise the child, self-update at start" |
| Category | foundation |
| Lifecycle | Process entry — runs once per server boot |
| Replaceability | Replaceable provided same flag surface and supervisor contract preserved |

## Purpose

Parses argv, supervises the Bun server child, installs a newer npm version before start, opens the default browser, and wires `--share` and `--cloudflared` into the tunnel manager. The dev/prod profile is read from `KANNA_RUNTIME_PROFILE` by branding (c3-305), not chosen here. Non-goals: HTTP routing, agent execution, persistent state — those live in c3-202 and downstream.

## Foundational Flow

| Aspect | Detail | Reference |
| --- | --- | --- |
| Precondition | Bun runtime available on PATH | c3-201 |
| Input — paths | Data dir resolved by getDataDir in branding | c3-305 |
| Input — port defaults | Shared port constants | c3-304 |
| Input — process helpers | Spawn/signal helpers | c3-209 |
| Initialization | bin/kanna runs the supervisor, which spawns kanna again in child mode | c3-201 |

## Business Flow

| Aspect | Detail | Reference |
| --- | --- | --- |
| Outcome | User runs one command and gets a working app + browser tab | c3-2 |
| Primary path | Supervisor spawns child → child parses flags and self-updates → starts server → opens browser | c3-202 |
| Alternate — share | --share triggers tunnel manager | c3-218 |
| Alternate — restart | Exit code 75 (startup update) or 76 (UI update) makes the supervisor spawn the child again | c3-220 |
| Failure — port in use | Tries the next port, up to 20 attempts; --strict-port fails instead | c3-202 |

## Governance

| Reference | Type | Governs | Precedence | Notes |
| --- | --- | --- | --- | --- |
| ref-local-first-data | ref | Defaults to localhost; --remote/--share are explicit opt-ins | must follow | No wider bind without flag |

## Contract

| Surface | Direction | Contract | Boundary | Evidence |
| --- | --- | --- | --- | --- |
| kanna CLI | IN | Accepts documented flags (--port, --share, --password, ...) and the plugin command. --password-file and --cloudflared-token-file read the secret from a file, so it stays out of the process list; a missing or empty file refuses to start | c3-2 | src/server/cli-runtime.ts |
| Spawned server child | OUT | Inherits stdio; restarts on exit code 75 or 76 | c3-202 | src/server/cli-supervisor.adapter.ts |
| Tunnel hookup | OUT | Passes the local URL to startShareTunnel and prints the public URL with a QR code | c3-218 | src/server/cli-runtime.ts |

## Change Safety

| Risk | Trigger | Detection | Required Verification |
| --- | --- | --- | --- |
| Flag parsing regression | New flag added without parser update | Wrong defaults at boot | bun run test src/server/cli-runtime.test.ts + manual kanna --help smoke against src/server/cli-runtime.ts |
| Restart loop | Bad exit-code handling | Process restarts forever | bun run test src/server/restart.test.ts + manual restart smoke against src/server/cli-supervisor.adapter.ts |

## Derived Materials

| Material | Must derive from | Allowed variance | Evidence |
| --- | --- | --- | --- |
| src/server/cli.ts | c3-201 Contract | Flag impl details | src/server/cli.ts |
