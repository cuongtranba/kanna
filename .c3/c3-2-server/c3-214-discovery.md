---
id: c3-214
c3-version: 4
c3-seal: fc2c60387830b806da6e2f2d9519dd150ef990dfb5e8c0f9343a2eaf1adcdf96
title: discovery
type: component
category: feature
parent: c3-2
goal: Scan Claude Code and Codex local history directories to surface candidate projects for the local-projects page.
uses:
    - ref-local-first-data
---

# discovery

## Goal

Scan Claude Code and Codex local history directories to surface candidate projects for the local-projects page.

## Parent Fit

| Field | Value |
| --- | --- |
| Container | c3-2 (server) |
| Parent Goal Slice | "Surface existing local Claude/Codex projects with zero config" |
| Category | feature |
| Lifecycle | Synchronous scan at server boot, repeated on demand; no background scanner |
| Replaceability | Replaceable provided projection shape preserved |

## Purpose

Walks Claude Code and Codex history directories on disk, identifies candidate projects, and emits a typed projection for the local-projects page. Non-goals: cloud lookup, repo cloning, persistent project state.

## Foundational Flow

| Aspect | Detail | Reference |
| --- | --- | --- |
| Precondition | Data dir + history paths resolvable | c3-204 |
| Input — paths | Claude projects folder and Codex home from the session scanner adapters; resolveLocalPath normalizes results | c3-204 |
| Internal state | Codex session metadata cached per file by mtime and size; Claude folders are read every scan | c3-214 |
| Initialization | Initial scan on server boot | c3-214 |

## Business Flow

| Aspect | Detail | Reference |
| --- | --- | --- |
| Outcome | Users see existing work without manual setup | c3-117 |
| Primary path | Scan → derive projection → push via read-models | c3-207 |
| Alternate — rescan | Runs on each local-projects subscription, on project open or create, and after a session import adds a project (no filesystem watch exists) | c3-208 |
| Alternate — open | project.open command consumes projection rows | c3-208 |

## Governance

| Reference | Type | Governs | Precedence | Notes |
| --- | --- | --- | --- | --- |
| ref-local-first-data | ref | Reads only local history paths | must follow | No network calls |

## Contract

| Surface | Direction | Contract | Boundary | Evidence |
| --- | --- | --- | --- | --- |
| Discovery projection | OUT | DiscoveredProject[] with localPath, title, modifiedAt, discoveredByProviders (AgentProvider[] of all adapters that found the path). A session file or project directory that vanishes during the scan is skipped, because Codex compresses its session files while Kanna reads them | c3-207 | src/server/discovery.adapter.ts |
| Rescan trigger | IN | refreshDiscovery calls discoverProjects on subscription, project open or create, and session import (no filesystem watch exists) | c3-208 | src/server/ws-router.ts, src/server/ws-router-project.ts |

## Change Safety

| Risk | Trigger | Detection | Required Verification |
| --- | --- | --- | --- |
| Scan stalls | Walker error not surfaced | Discovery list empty | bun run check against src/server/discovery.adapter.ts |
| Stale entries | A caller that adds a project skips refreshDiscovery | UI lists outdated projects until the next local-projects subscription | Reopen the local-projects page; grep -rn "fs.watch" src/server/discovery.adapter.ts confirms no filesystem watch exists |

## Derived Materials

| Material | Must derive from | Allowed variance | Evidence |
| --- | --- | --- | --- |
| src/server/discovery.adapter.ts | c3-214 Contract | Scan detail | src/server/discovery.adapter.ts |
