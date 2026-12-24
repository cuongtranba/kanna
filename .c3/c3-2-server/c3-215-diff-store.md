---
id: c3-215
c3-version: 4
c3-seal: 85f02e74aacff56d2e1b688931f5114ec58126f844e9d03da4a6f1d3bcfdf2a0
title: diff-store
type: component
category: feature
parent: c3-2
goal: Read git state for a chat's checkout (changed files, branch, history) and run the branch, commit and publish operations the changes panel offers.
uses:
    - ref-tool-hydration
---

# diff-store

## Goal

Read git state for a chat's checkout (changed files, branch, history) and run the branch, commit and publish operations the changes panel offers.

## Parent Fit

| Field | Value |
| --- | --- |
| Container | c3-2 (server) |
| Parent Goal Slice | "Show and commit the git changes in a chat's checkout" |
| Category | feature |
| Lifecycle | In-memory snapshot per repo path, empty at boot and filled by refreshSnapshot |
| Replaceability | Replaceable provided diff snapshot contract preserved |

## Purpose

Keeps one snapshot per repo path with the changed files, branch, upstream counts and recent history that git reports, and answers patch, branch, commit, discard and GitHub publish requests for that path. Powers the changes panel and commit message synthesis. Non-goals: tool dispatch, transcript persistence — those live in c3-210.

## Foundational Flow

| Aspect | Detail | Reference |
| --- | --- | --- |
| Precondition | git on PATH; a folder that is not a repo reports status no\_repo | c3-2 |
| Input — paths | The chat's working directory, resolved by ws-router | c3-208 |
| Input — git | Runs git status, diff, show and log through the git runner | c3-215 |
| Internal state | Map of repo path → snapshot | c3-215 |

## Business Flow

| Aspect | Detail | Reference |
| --- | --- | --- |
| Outcome | UI shows the checkout's changed files, patches and branch state | c3-208 |
| Primary path | chat.refreshDiffs → refreshSnapshot → broadcast when the snapshot changed | c3-208 |
| Alternate — commit | generateCommitMessage sends the selected patches to quick-response, commitFiles commits them | c3-213 |
| Alternate — patch | readPatch builds one changed file's patch on request | c3-208 |

## Governance

| Reference | Type | Governs | Precedence | Notes |
| --- | --- | --- | --- | --- |
| ref-tool-hydration | ref | Applies to transcript tool entries, not to the git diffs read here | must follow | Keep tool entries out of this store |

## Contract

| Surface | Direction | Contract | Boundary | Evidence |
| --- | --- | --- | --- | --- |
| getSnapshot(repoPath) | OUT | Returns the ChatDiffSnapshot last read for that path, status unknown before the first refresh | c3-208 | src/server/diff-store.ts |
| refreshSnapshot(repoPath) | IN | Re-reads git state and returns whether the snapshot changed | c3-208 | src/server/diff-store.ts |
| Git runner | OUT | runGit(args, cwd, signal?) and tryRunGit(args, cwd, timeoutMs?) run git through spawnCapture with the non-interactive env (GIT_TERMINAL_PROMPT=0 and askpass stubs) on top of projectProcessEnv; tryRunGit returns null on spawn failure or timeout | c3-209 | src/server/git-runner.adapter.ts |

## Change Safety

| Risk | Trigger | Detection | Required Verification |
| --- | --- | --- | --- |
| Stale snapshot | A git operation returns without refreshSnapshot | UI shows a file that is no longer changed | bun run test src/server/diff-store.test.ts |

## Derived Materials

| Material | Must derive from | Allowed variance | Evidence |
| --- | --- | --- | --- |
| src/server/diff-store.ts | c3-215 Contract | Diff impl detail | src/server/diff-store.ts |
