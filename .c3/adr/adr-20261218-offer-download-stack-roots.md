---
id: adr-20261218-offer-download-stack-roots
c3-seal: 9f3f456ce41260899a0a61060b242634a8fad5b50473d645febba239ee3a2224
title: offer-download-stack-roots
type: adr
goal: 'Let `offer_download` and `preview_file` resolve a file in any project root bound to the chat: the primary root and each stack binding''s additional worktree. Issue #1692, part C; parts A and B landed under adr-20261217-offer-deliverables-and-download-any-preview.'
status: done
date: "2026-12-18"
---

## Goal

Let `offer_download` and `preview_file` resolve a file in any project root bound to the chat: the primary root and each stack binding's additional worktree. Issue #1692, part C; parts A and B landed under adr-20261217-offer-deliverables-and-download-any-preview.

## Context

Both tools resolved the path with resolveExistingProjectFile against KannaMcpArgs.localPath only, which refuses absolute paths and any `../` path. A chat bound to a stack is told by the system prompt that it can read and edit its additional projects, yet offering or previewing a file there returned File not found or Invalid project file path, and the agent had to copy the file into the primary root.

## Decision

project-file-path.ts gains resolveExistingBoundFile(roots, rawPath): it resolves the path against each root in order (primary first), skips a root that does not lexically contain the target or equals it, and returns the first existing file with the root it came from; otherwise the first in-root miss, or Invalid project file path when no root contains the path. Containment stays the lexical isPathInside check used today. KannaMcpArgs gains additionalRoots, which startClaudeSession fills from the stack's additionalDirectories; a folder-restricted subagent already receives none, so it stays confined to its own root. offer\_download keeps the project-scoped content URL for a primary-root file and uses the local-file URL for any other root, because /api/projects/:id/files resolves against the project's localPath, not a binding's worktreePath. Rejected: the binding's projectId with the project-scoped URL, for that reason.

## Affected Topology

| Entity | Type | Why affected | Evidence | Governance review |
| --- | --- | --- | --- | --- |
| c3-0 | system | N.A - named only to complete the top-down descent | c3-0#n3@v1:sha256:c9f10a833b3e499d1329f9637c65ac8e7c7b9f78b6210e91ff3f44b8d31e38bc "${GOAL}" | none |
| c3-2 | container | N.A - named only to complete the top-down descent | c3-2#n13176@v1:sha256:87984e312939cc03eed326c220cafc5c1bc82c40e789678100477a162a4901ce "Run the local Bun backend: serve HTTP+WebSocket on localhost, coordinate Claude + Codex agent turns, persist events, and broadcast derived read models." | none |
| c3-226 | component | its preview\_file contract row gains bound-root resolution and an offer\_download row is added | c3-226#n14546@v1:sha256:71be1bf5384b5280a8b9a8627a7ef53162211447c713bf7e0a3bf0a0b10eb936 "preview_file tool" | containment unchanged: never serve a path outside every bound root |

## Work Breakdown

| Area | Detail | Evidence |
| --- | --- | --- |
| Resolution | resolveExistingBoundFile | src/server/project-file-path.ts |
| Tools | both resolvers use the bound roots; offer URL per root | src/server/kanna-mcp.ts |
| Session | pass additionalRoots from additionalDirectories | src/server/claude-session-start.ts |

## Enforcement Surfaces

| Surface | Behavior | Evidence |
| --- | --- | --- |
| kanna-mcp.test.ts | an additional-root file is served given root-relative, absolute or sibling-relative; a path outside every bound root is refused by both tools | bun run test src/server/kanna-mcp.test.ts |

## Verification

| Check | Result |
| --- | --- |
| bun run test | pass |
| bun run check, bun run check:arch, bun run lint:limits, bun run lint:usestate | exit 0 |
| c3x check | exits 0 |
