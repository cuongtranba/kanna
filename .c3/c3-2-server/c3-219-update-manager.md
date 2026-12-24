---
id: c3-219
c3-version: 4
c3-seal: 03344f3fcbb1c7ba6cfdc92d0a505459da32ce07ae77267886e58edcca8e8682
title: update-manager
type: component
category: feature
parent: c3-2
goal: Detect newer kanna-code versions, expose update state to the UI, and reload the app via a swappable strategy.
uses:
    - ref-cqrs-read-models
    - ref-strong-typing
    - rule-strong-typing
---

# update-manager

## Goal

Detect newer kanna-code versions, expose update state to the UI, and reload the app via a swappable strategy.

## Parent Fit

| Field | Value |
| --- | --- |
| Container | c3-2 (server) |
| Parent Goal Slice | "Detect new versions and reload via swappable strategies (npm/pm2/git)" |
| Category | feature |
| Lifecycle | Singleton manager; checks run when a client sends update.check |
| Replaceability | Replaceable provided checker/reloader interface contract preserved |

## Purpose

Runs version checks on request with a 5-minute cache, exposes typed update state via a projection, and triggers reloads through a swappable `UpdateChecker` + `UpdateReloader` pair (npm/supervisor default, git/pm2 opt-in). Non-goals: HTTP serving, persistence, restart mechanics — those live in c3-220.

## Foundational Flow

| Aspect | Detail | Reference |
| --- | --- | --- |
| Precondition | Strategy chosen via KANNA_RELOADER env | c3-219 |
| Input — strategy module | Checker + reloader factories | c3-219 |
| Input — ws-router | Sends the check and install commands; pushes the update topic on every snapshot change | c3-208 |
| Internal state | Current UpdateSnapshot plus the in-flight check and install promises | c3-219 |

## Business Flow

| Aspect | Detail | Reference |
| --- | --- | --- |
| Outcome | Users see update banner and can trigger reload | c3-101 |
| Primary path | update.check → checker → snapshot → update topic push | c3-208 |
| Alternate — apply | User confirms → reloader installs → restart_pending snapshot → cli.ts stops the server and exits 76 | c3-220 |
| Alternate — pm2 strategy | git pull --ff-only → bun install when the lockfile changed → bun run build → the process exits and pm2 autorestart relaunches it | c3-219 |
| Failure — install error | Surfaces structured UpdateInstallError | c3-208 |

## Governance

| Reference | Type | Governs | Precedence | Notes |
| --- | --- | --- | --- | --- |
| ref-cqrs-read-models | ref | Update state projected over WS | must follow | Push, never pull |
| ref-strong-typing | ref | Typed checker/reloader interfaces | must follow | No any, no globals |
| rule-strong-typing | rule | Compliance target added by c3x wire; refine what must be reviewed or complied with before handoff. | wired compliance target beats uncited local prose | Added by c3x wire for explicit compliance review. |

## Contract

| Surface | Direction | Contract | Boundary | Evidence |
| --- | --- | --- | --- | --- |
| Update projection | OUT | Typed update state for UI | c3-208 | src/server/update-manager.ts |
| installUpdate() and forceReload() | IN | installUpdate checks first when no update is known, then runs the reloader; forceReload runs the reloader without a check | c3-208 | src/server/update-manager.ts |
| Strategy factory | IN/OUT | Returns checker + reloader pair | c3-219 | src/server/update-strategy.ts |

## Change Safety

| Risk | Trigger | Detection | Required Verification |
| --- | --- | --- | --- |
| Hardcoded strategy regression | Manager imports specific reloader | Tests fail without env | bun run test src/server/update-manager.test.ts |
| Reloader misfire | pm2 strategy edit | Service stuck after reload | bun run test src/server/update-strategy.test.ts |

## Derived Materials

| Material | Must derive from | Allowed variance | Evidence |
| --- | --- | --- | --- |
| src/server/update-manager.ts | c3-219 Contract | State machine detail | src/server/update-manager.ts |
| src/server/update-strategy.ts | c3-219 Contract | Strategy implementations | src/server/update-strategy.ts |
| src/server/update-manager.test.ts | c3-219 Contract | Manager test cases | src/server/update-manager.test.ts |
| src/server/update-strategy.test.ts | c3-219 Contract | Strategy test cases | src/server/update-strategy.test.ts |
