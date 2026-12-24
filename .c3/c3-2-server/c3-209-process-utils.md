---
id: c3-209
c3-version: 4
c3-seal: dc75e50099b1a44031a072df0c808aa25d21b5917ae58f83abc61bda06e28249
title: process-utils
type: component
category: foundation
parent: c3-2
goal: Provide helpers for running, capturing, and signaling child processes (terminals, git and other CLI commands, loop verify commands).
uses:
    - ref-strong-typing
    - rule-strong-typing
---

# process-utils

## Goal

Provide helpers for running, capturing, and signaling child processes (terminals, git and other CLI commands, loop verify commands).

## Parent Fit

| Field | Value |
| --- | --- |
| Container | c3-2 (server) |
| Parent Goal Slice | "Manage child-process lifecycles uniformly across features" |
| Category | foundation |
| Lifecycle | Pure helper module |
| Replaceability | Replaceable provided spawn/signal helper signatures preserved |

## Purpose

Wraps the Bun and Node child-process APIs into typed helpers (capture a command, start a detached process, probe for a command, signal a process group) that features call rather than reinventing process lifecycle logic. Non-goals: domain-specific process orchestration — that belongs to feature components.

## Foundational Flow

| Aspect | Detail | Reference |
| --- | --- | --- |
| Precondition | Bun runtime spawn API available | c3-2 |
| Input — typed handles | StdioProcess, the child handle the Codex and Antigravity spawners return | c3-211 |
| Internal state | None — helpers manage state per call | c3-209 |
| Initialization | Imported lazily by feature modules | c3-210 |

## Business Flow

| Aspect | Detail | Reference |
| --- | --- | --- |
| Outcome | Features dispose child processes cleanly | c3-2 |
| Primary path | spawnCapture runs argv with stdin ignored → drains stdout and stderr → awaits exit | c3-215 |
| Alternate — signal | signalProcessGroup sends one signal to the group, falling back to the child; no timed escalation | c3-216 |
| Alternate — CLI | cli-runtime uses hasCommand and spawnSyncCapture to install an update and spawnDetached to open the browser; the supervisor spawns its child itself | c3-201 |

## Governance

| Reference | Type | Governs | Precedence | Notes |
| --- | --- | --- | --- | --- |
| ref-strong-typing | ref | Typed child-process handles | must follow | No any for spawn options |
| rule-strong-typing | rule | Compliance target added by c3x wire; refine what must be reviewed or complied with before handoff. | wired compliance target beats uncited local prose | Added by c3x wire for explicit compliance review. |

## Contract

| Surface | Direction | Contract | Boundary | Evidence |
| --- | --- | --- | --- | --- |
| spawnCapture(argv, options) | OUT | Runs a command and resolves { stdout, stderr, exitCode }; an abort signal kills it | c3-215 | src/server/process-utils.adapter.ts |
| signalProcessGroup(target, signal) | OUT | Signals the process group, else the child, and returns whether it was delivered; it does not wait or escalate | c3-216 | src/server/process-utils.adapter.ts |

## Change Safety

| Risk | Trigger | Detection | Required Verification |
| --- | --- | --- | --- |
| Zombie process leak | Helper skips wait on exit | Process count grows over session | bun run check against src/server/process-utils.adapter.ts |
| Group signal regression | signalProcessGroup reaches only the child | Grandchildren outlive a closed terminal | bun run test src/server/terminal-manager.test.ts |

## Derived Materials

| Material | Must derive from | Allowed variance | Evidence |
| --- | --- | --- | --- |
| src/server/process-utils.adapter.ts | c3-209 Contract | Helper detail | src/server/process-utils.adapter.ts |
