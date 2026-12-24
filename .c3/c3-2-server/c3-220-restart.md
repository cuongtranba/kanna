---
id: c3-220
c3-version: 4
c3-seal: 7e045cdf2227a8a46eb61cb0b5f6e7597b0b0e84c714194530e9e2114ac3a53e
title: restart
type: component
category: feature
parent: c3-2
goal: Implement in-place server restart (self-relaunch) after a version update.
uses:
    - ref-ws-subscription
---

# restart

## Goal

Implement in-place server restart (self-relaunch) after a version update.

## Parent Fit

| Field | Value |
| --- | --- |
| Container | c3-2 (server) |
| Parent Goal Slice | "Self-relaunch the server cleanly after upgrades" |
| Category | feature |
| Lifecycle | Stateless constants and pure functions shared by the CLI child and its supervisor |
| Replaceability | Replaceable provided the exit-code and env var contract is preserved |

## Purpose

Owns the contract between the CLI child and its supervisor: exit code 75 for a self-update installed at startup, 76 for an update installed from the UI, and the env vars that pass child mode, command and one-shot flags. cli.ts exits with the code after the server stops and cli-supervisor.adapter.ts spawns a fresh process. Non-goals: update detection, version selection — those live in c3-219.

## Foundational Flow

| Aspect | Detail | Reference |
| --- | --- | --- |
| Precondition | CLI is supervising the server | c3-201 |
| Input — lifetime | Stop runs the quiesce, settle and teardown phases before the exit | c3-202 |
| Input — update manager | A restart_pending snapshot makes cli.ts stop and exit | c3-219 |
| Initialization | Imported by the CLI child and its supervisor; nothing is registered at boot | c3-201 |

## Business Flow

| Aspect | Detail | Reference |
| --- | --- | --- |
| Outcome | Users upgrade without manual kill/restart | c3-2 |
| Primary path | restart_pending snapshot → cli.ts stops the server → exit 76 → supervisor respawns the child without opening a browser or self-updating | c3-201 |
| Alternate — startup update | maybeSelfUpdate installs before the server starts → exit 75 → respawn; a second 75 in a row turns self-update off for the next child | c3-201 |
| Failure — shutdown step error | The failed step is logged and the rest still run; there is no grace-period timeout | c3-202 |

## Governance

| Reference | Type | Governs | Precedence | Notes |
| --- | --- | --- | --- | --- |
| ref-ws-subscription | ref | Restart state pushed via WS | must follow | Clients observe state |

## Contract

| Surface | Direction | Contract | Boundary | Evidence |
| --- | --- | --- | --- | --- |
| shouldRestartCliProcess and isUiUpdateRestart | OUT | The first is true only for exit 75 or 76 and the second only for 76, both with no signal | c3-201 | src/server/restart.ts |
| Child env vars | IN/OUT | KANNA_CLI_MODE, KANNA_CLI_CHILD_COMMAND, KANNA_CLI_CHILD_ARGS, KANNA_SUPPRESS_OPEN_ONCE and KANNA_DISABLE_SELF_UPDATE; parseChildArgsEnv rejects anything but a JSON string array | c3-201 | src/server/restart.ts |

## Change Safety

| Risk | Trigger | Detection | Required Verification |
| --- | --- | --- | --- |
| Shutdown skipped | cli.ts exits before result.stop() resolves | Teardown does not finish and events are not flushed | bun run check against src/server/cli.ts |
| Exit code drift | Code changed without CLI update | CLI fails to relaunch | bun run test src/server/restart.test.ts, then a manual restart smoke |

## Derived Materials

| Material | Must derive from | Allowed variance | Evidence |
| --- | --- | --- | --- |
| src/server/restart.ts | c3-220 Contract | Constant and parser detail | src/server/restart.ts |
