---
id: adr-20261217-offer-deliverables-and-download-any-preview
c3-seal: 8186fb7c74bef7aa8c831e7e656deb0631945a312f084d778b16edda782a78dc
title: offer-deliverables-and-download-any-preview
type: adr
goal: 'Make a file the agent produces reach the user without a second request: the Claude system prompt tells the agent to call `offer_download` for a deliverable before its final reply, and the preview sheet offers Download for every card origin. Issue #1692, parts A and B; part C (stack-root resolution) touches protected paths and is left to the owner.'
status: proposed
date: "2026-12-17"
---

## Goal

Make a file the agent produces reach the user without a second request: the Claude system prompt tells the agent to call `offer_download` for a deliverable before its final reply, and the preview sheet offers Download for every card origin. Issue #1692, parts A and B; part C (stack-root resolution) touches protected paths and is left to the owner.

## Context

Transcripts showed turns that wrote an export, a PDF or a GIF and ended with its path in prose, after which the user's whole next message asked for the file. The base prompt had a rule for files to read (`preview_file`) and none for files to get, and adr-20260704-preview-file-in-chat made a preview card Share-only, so a previewed PDF or video could be viewed but not saved.

## Decision

The base prompt gains an offer paragraph after the preview paragraph, built from `OFFER\_DOWNLOAD\_TOOL\_NAME` and `PREVIEW\_FILE\_TOOL\_NAME`, so the tool names keep one owner. `FilePreviewSheet` renders Download for every origin; this supersedes the Share-only rule of adr-20260704-preview-file-in-chat, because a preview and a download are not exclusive for a PDF or a video and the agent should not have to choose. Rejected: an end-of-turn guard that notices a written deliverable with no offer, deferred until the prompt rule is measured.

## Affected Topology

| Entity | Type | Why affected | Evidence | Governance review |
| --- | --- | --- | --- | --- |
| c3-0 | system | N.A - named only to complete the top-down descent | c3-0#n3@v1:sha256:c9f10a833b3e499d1329f9637c65ac8e7c7b9f78b6210e91ff3f44b8d31e38bc "${GOAL}" | none |
| c3-1 | container | N.A - named only to complete the top-down descent | c3-1#n12052@v1:sha256:e6ee951578f4d61705ac19fe636ff75594655216f900a12ae302ea0a1d8607a8 "Render the chat experience: hydrate transcripts, accept input, drive sidebar/settings, and stay synchronized with server state via WebSocket subscriptions." | none |
| c3-2 | container | N.A - named only to complete the top-down descent | c3-2#n13144@v1:sha256:87984e312939cc03eed326c220cafc5c1bc82c40e789678100477a162a4901ce "Run the local Bun backend: serve HTTP+WebSocket on localhost, coordinate Claude + Codex agent turns, persist events, and broadcast derived read models." | none |
| c3-3 | container | N.A - named only to complete the top-down descent | c3-3#n15839@v1:sha256:14758c535c5f7fc755f25004ead7b6d64058321bc3599252e111f640e63dc53e "Publish the wire protocol, core domain types, tool-call normalization, port and branding config that both client and server import — a thin seam that keeps the " | none |
| c3-114 | component | FilePreviewSheet renders Download for every origin | c3-114#n12534@v1:sha256:27c34f0051a7a59d7cab24990ec538a17e38cf2740694a17b24b0257ac9fc82f "Render each transcript entry kind (text, tool call, write_file, delete_file, plan, diff, ...) consistently, with collapse/expand and status." | ref-tool-hydration: card hydration unchanged |
| c3-226 | component | its preview\_file contract row named the Share-only sheet | c3-226#n14468@v1:sha256:4786065dce1ad3f824edecdb7713013d224c3e56963122d3ddd6d1d39e78fdd5 "Host the in-process MCP server that the Claude session attaches" | contract row updated; no code change |
| c3-301 | component | the base system prompt gains the offer rule | c3-301#n15865@v1:sha256:f052cf0299d7d5dbfada18fbbf1a7e952442b4016787c6c30723382112309b38 "Declare core domain types (projects, chats, turns, transcript entries, provider catalog shape) shared by client and server." | none |

## Work Breakdown

| Area | Detail | Evidence |
| --- | --- | --- |
| Prompt | offer paragraph after the preview paragraph | src/shared/kanna-system-prompt.ts |
| Preview sheet | Download for every origin | src/client/components/messages/file-preview/FilePreviewSheet.tsx |

## Enforcement Surfaces

| Surface | Behavior | Evidence |
| --- | --- | --- |
| kanna-system-prompt.test.ts | the base prompt carries the offer rule | bun run test src/shared/kanna-system-prompt.test.ts |
| FilePreviewSheet.test.tsx | an offered file and a previewed file both render Download and Share | bun run test src/client/components/messages/file-preview/FilePreviewSheet.test.tsx |

## Verification

| Check | Result |
| --- | --- |
| bun run test | pass |
| bun run check, bun run check:arch, bun run lint:limits, bun run lint:usestate | exit 0 |
| c3x check | exits 0 |
