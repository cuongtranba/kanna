---
id: adr-20261223-remove-unused-token-pool-methods
c3-seal: f442d705e19c83781873708b5d2e5df9a7c221d8eb915329dce14e8c6ba9dd50
title: remove-unused-token-pool-methods
type: adr
goal: Remove four public methods of the OAuth token pool that no production code calls, allLimited, takeStaleOwners, markDisabled and markEnabled, and make the c3-224 contract describe the rotation that Kanna actually performs.
status: accepted
date: "2026-12-23"
---

## Goal

Remove four public methods of the OAuth token pool that no production code calls, allLimited, takeStaleOwners, markDisabled and markEnabled, and make the c3-224 contract describe the rotation that Kanna actually performs.

## Context

adr-20260522-oauth-token-share-cap decided that rotation would read `takeStaleOwners(id)` before marking a shared token, then respawn every chat that held it. The code never did that. `rotateOrPropose` in `src/server/claude-session-error-handler.ts` marks the token and rotates only the chat whose own turn failed; other holders that fail inside the dedupe window rotate the same way, with a stagger. `allLimited`, `markDisabled` and `markEnabled` also had tests and no caller: refusal uses `hasUsable` and `describeUnavailability`, and disabling a token is a settings write. The c3-224 contract still told a caller that it MUST invoke `takeStaleOwners` first, which no caller did.

## Decision

Delete the four methods with the tests that only exercised them, and correct the c3-224 Purpose and Contract. `markLimited` and `markError` keep clearing the owner set themselves, so a caller has no step to remember. Runtime behaviour does not change. The part of adr-20260522-oauth-token-share-cap that respawns every stale owner is not implemented and is no longer described as if it were: a chat that holds the token and has not failed keeps its running session on it, and rotates after its own next request fails. Building that proactive move is a separate decision.

## Affected Topology

| Entity | Type | Why affected | Evidence | Governance review |
| --- | --- | --- | --- | --- |
| c3-0 | system | N.A - named only to complete the top-down descent | c3-0#n3@v1:sha256:c9f10a833b3e499d1329f9637c65ac8e7c7b9f78b6210e91ff3f44b8d31e38bc | none |
| c3-2 | container | N.A - named only to complete the top-down descent | c3-2#n13360@v1:sha256:87984e312939cc03eed326c220cafc5c1bc82c40e789678100477a162a4901ce | none |
| c3-224 | component | Four public methods leave the pool, and the Purpose and Contract stop requiring a call that no code makes | c3-224#n14659@v1:sha256:667c7db5d2e678e8b7f33a641d2757efdcee027a2cdef1d159b9e83f93b76bad | Purpose and four Contract rows corrected, takeStaleOwners row removed |

## Alternatives Considered

| Alternative | Rejected because |
| --- | --- |
| Call takeStaleOwners from rotateOrPropose, as adr-20260522-oauth-token-share-cap planned | It would respawn chats whose turns are healthy or idle, which is a behaviour change that needs its own decision and tests |
| Keep the methods for later use | Tests held them in place while the contract claimed a precondition that nothing enforced |

## Verification

| Check | Result |
| --- | --- |
| rg for the four method names over src, scripts, e2e, apps and wiki | no match |
| bun run test src/server/oauth-pool/oauth-token-pool.test.ts src/server/agent.oauth-rotation.test.ts src/server/agent.oauth-token-share-cap.test.ts | pass |
