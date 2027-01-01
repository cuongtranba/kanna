---
id: adr-20270101-offer-download-worktree-url
c3-seal: f30163915177701b3eb8b37591a4736c8c046c6a3d99eb7cadfe5a562bc49524
title: offer-download-worktree-url
type: adr
goal: 'Make every offer_download card reachable in a chat that runs in its own worktree: the tool returns the local-file content URL for a file in any bound root, so a file the agent just wrote no longer renders as File no longer available.'
status: done
date: "2027-01-01"
---

## Goal

Make every offer_download card reachable in a chat that runs in its own worktree: the tool returns the local-file content URL for a file in any bound root, so a file the agent just wrote no longer renders as File no longer available.

## Context

resolveOfferDownload returned the project-scoped URL (/api/projects/:id/files/<relative>/content) when the file sat in the chat's primary root, and the local-file URL otherwise. handleProjectFileContent resolves that relative path against the project's localPath, the main checkout. A chat started in a worktree has the worktree as its primary root, so a file that exists only there (a render, an export, any untracked deliverable) answered 404 to the card's HEAD probe and ProbedFileCard showed File no longer available. Seen in chat e186695a: two MP4s present on disk under .kanna-worktrees/omninoise/kanna-chat-e186695a, both cards disabled. adr-20260704-preview-file-in-chat chose the local-file URL for preview_file for this exact reason; adr-20261218-offer-download-stack-roots kept the project-scoped URL for the primary root on the assumption that the primary root is the project's localPath.

## Decision

resolveOfferDownload builds the URL with buildLocalFileContentUrl for every bound root, and resolveWorkspaceFile becomes that same resolution plus the previewable-kind gate, so the two tools cannot disagree again. Containment is unchanged: resolveExistingBoundFile still refuses a path outside every bound root. Transcripts already hold offers with the project-scoped URL, so OfferDownloadMessage links to the local-file URL of the tool's path argument when that argument is absolute; an old offer given a relative path keeps its recorded URL, because the worktree it was relative to is not in the transcript entry. Rejected: resolving /api/projects/:id/files against the project's chat worktrees, because the route has no chat and the same relative path can exist in several worktrees with different bytes.

## Affected Topology

| Entity | Type | Why affected | Evidence | Governance review |
| --- | --- | --- | --- | --- |
| c3-0 | system | N.A - named only to complete the top-down descent | c3-0#n3@v1:sha256:5a5a3f2537f84a7b219a0894ea28a714322ae36ef90bcf1963d8ff838d69c0c6 | none |
| c3-2 | container | N.A - named only to complete the top-down descent | c3-2#n14293@v1:sha256:8b34ae9ba46698162f14a3ad04e2cf28b4999741e06e638905211ffac045a066 | none |
| c3-226 | component | its offer\_download contract row now states the local-file URL for every root | c3-226#n15664@v1:sha256:584366100c2394001d38b31b3cff07c2ba56a020dc44f93f23c2aac03ac898bb | containment unchanged: never serve a path outside every bound root |

## Verification

| Check | Result |
| --- | --- |
| bun run test src/server/kanna-mcp.test.ts src/client/components/messages/OfferDownloadMessage.test.tsx | pass |
| bun run check, bun run check:arch | exit 0 |
| c3x check | exits 0 |
