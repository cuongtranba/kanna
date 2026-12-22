---
id: adr-20261222-mermaid-13-error-frame-no-dom-shim
c3-seal: f03e5f6fdbd3a8a0b00e3a8c53412a146644cff3eb7ee6a3816186960e84bb41
title: mermaid-13-error-frame-no-dom-shim
type: adr
goal: 'Move Kanna to mermaid 13 without losing the detail of a rejected diagram: read mermaid 13''s error frame, drop the server-side DOM shim its DOM-free parser no longer needs, and leave the unquoted-label advice to mermaid.'
status: accepted
date: "2026-12-22"
---

## Goal

Move Kanna to mermaid 13 without losing the detail of a rejected diagram: read mermaid 13's error frame, drop the server-side DOM shim its DOM-free parser no longer needs, and leave the unquoted-label advice to mermaid.

## Context

Mermaid 13 is a rewrite. It replaced the jison messages ("Lexical error on line N. Unrecognized text.", "Expecting 'SQE', got 'PS'") with a code frame that starts "Error at line N, column M:". `parseMermaidError` matched only the old header, so under mermaid 13 every rejection lost its line, its caret excerpt and its hint, in the transcript and in validate\_mermaid. adr-20260810-mermaid-validation-gate installed a DOM shim around the import because mermaid 12 loaded DOMPurify; mermaid 13 parses and renders with no document at all.

## Decision

`parseMermaidError` reads the mermaid 13 frame only: the header, the two frame lines and the Expected line, never the notes that follow. The old format is dropped because the client and the server load the same pinned package. The hint table keeps the one case mermaid does not explain, a path label opened by `[/`, and loses the jison token table, because mermaid 13 names the character and the quoting itself. `mermaid-parse.adapter.ts` imports mermaid directly; this supersedes the scoped DOM shim of adr-20260810-mermaid-validation-gate. The system prompt no longer says mermaid blames the following line for a short dotted link, because mermaid 13 blames the right one.

## Affected Topology

| Entity | Type | Why affected | Evidence | Governance review |
| --- | --- | --- | --- | --- |
| c3-0 | system | N.A - named only to complete the top-down descent | c3-0#n3@v1:sha256:c9f10a833b3e499d1329f9637c65ac8e7c7b9f78b6210e91ff3f44b8d31e38bc "${GOAL}" | none |
| c3-2 | container | N.A - named only to complete the top-down descent | c3-2#n13279@v1:sha256:87984e312939cc03eed326c220cafc5c1bc82c40e789678100477a162a4901ce "Run the local Bun backend: serve HTTP+WebSocket on localhost, coordinate Claude + Codex agent turns, persist events, and broadcast derived read models." | none |
| c3-3 | container | N.A - named only to complete the top-down descent | c3-3#n15975@v1:sha256:14758c535c5f7fc755f25004ead7b6d64058321bc3599252e111f640e63dc53e "Publish the wire protocol, core domain types, tool-call normalization, port and branding config that both client and server import — a thin seam that keeps the " | none |
| c3-226 | component | validate\_mermaid no longer installs a DOM shim, and its failure mode is now the error frame | c3-226#n14603@v1:sha256:4786065dce1ad3f824edecdb7713013d224c3e56963122d3ddd6d1d39e78fdd5 "Host the in-process MCP server that the Claude session attaches" | contract row and change-safety row updated |
| c3-301 | component | owns the error parser, the hints and the system prompt | c3-301#n16001@v1:sha256:f052cf0299d7d5dbfada18fbbf1a7e952442b4016787c6c30723382112309b38 "Declare core domain types (projects, chats, turns, transcript entries, provider catalog shape) shared by client and server." | rule-strong-typing: the adapter leaves the dynamic-module allowlist |

## Work Breakdown

| Area | Detail | Evidence |
| --- | --- | --- |
| Error parser | reads the mermaid 13 frame | src/shared/mermaidError.ts |
| Hints | jison token table removed | src/shared/mermaid-hints.ts |
| Adapter | DOM shim removed | src/server/mermaid-parse.adapter.ts |
| Prompt | dotted-link wording | src/shared/kanna-system-prompt.ts |

## Enforcement Surfaces

| Surface | Behavior | Evidence |
| --- | --- | --- |
| mermaid-parse.adapter.test.ts | the real parser's rejection yields a line, an excerpt and the quoted fix, and parsing works in a process with no document | bun run test src/server/mermaid-parse.adapter.test.ts |
| mermaidRepair.parity.test.ts | every repair rule still rewrites a spelling mermaid rejects | bun run test src/shared/mermaidRepair.parity.test.ts |

## Verification

| Check | Result |
| --- | --- |
| bun run test | pass |
| bun run check, bun run check:arch, bun run lint:limits, bun run lint:usestate | exit 0 |
| c3x check | exits 0 |
