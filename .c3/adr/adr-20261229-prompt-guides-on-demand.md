---
id: adr-20261229-prompt-guides-on-demand
c3-seal: 13b684a921ddf6cc2b88cd5f2d1fa8b552c9ead01f6f02ceb83299f39bd7da57
title: prompt-guides-on-demand
type: adr
goal: Load the two largest guides in Kanna's session instructions, the generative UI format and the MCP skill catalog, only when a task needs them, without making either one harder for the model to find.
status: done
date: "2026-12-29"
---

## Goal

Load the two largest guides in Kanna's session instructions, the generative UI format and the MCP skill catalog, only when a task needs them, without making either one harder for the model to find.

## Context

Kanna's instructions cost 16,757 tokens at the start of a Claude chat, and 12,055 of them were these two guides. The generative UI section held the whole component catalog and a worked example (4,618 tokens). The MCP skill roster held up to 60 described rows (7,437 tokens), so with 150 skills served, 90 were never named and could not be found. No scanned session wrote a view and four loaded an MCP skill. Anthropic's guidance for tool search is to defer a catalog of 10 or more entries, keep search on names and descriptions, return about five matches, and tell the model what it can search for. Claude Code's own skill listing keeps every name and drops descriptions when it is over budget.

## Decision

Claude's instructions carry renderGenUIPointerSection, which says what a view is for and names the ui\_guide tool; ui\_guide returns renderGenUIPromptSection unchanged, so the catalog still has one owner. Codex and Antigravity have no such tool and keep the full section.

The MCP skill section describes up to 10 skills in full. Above that it lists every name, grouped by server, and points to search\_skills, which Claude, Codex and Antigravity all have. McpSkillHost.search ranks names above descriptions with rankByQuery, the rarity-weighted ranking memory search already used, now in src/shared/text-rank.ts with both callers on it. It returns at most five rows with the server and URI that read\_skill takes.

## Affected Topology

| Entity | Type | Why affected | Evidence | Governance review |
| --- | --- | --- | --- | --- |
| c3-226 | component | McpSkillHost gains search and the host offers search\_skills | c3-226#n15434@v1:sha256:8236ddf6e8d3ad40cc67e64f8bc6857a555a5bebaa79fde79631563a14073532 | ref-strong-typing: the input is one zod schema shared by the Claude and Codex tools |
| c3-240 | component | ui\_guide is registered beside validate\_ui | c3-240#n16273@v1:sha256:61617cf5992f2817aa991f0384323f5c714f0fe16cea500a11e52efeb1f5d490 | rule-colocated-bun-test: the pointer and the guide are tested together |
| c3-315 | component | The prompt section splits into a pointer and the full guide | c3-315#n17421@v1:sha256:3bbe94e21c1e47d273dcfdf767e587ebedc96482ac3ca88eecc7b8f846f67169 | rule-strong-typing: the guide is still generated from the catalog |

## Alternatives Considered

| Alternative | Rejected because |
| --- | --- |
| Show the first 15 skills with descriptions | The order is by server and folder, not relevance, so most skills would still be invisible |
| Drop the names too and offer only search | The model has nothing to recognise a match by and must guess that a search is worth a call |
| Hide MCP skills whose name matches a local skill | Codex does not have every local Claude skill, and a name costs only a few tokens |
| Rank with embeddings | A new dependency for a few hundred short rows; word ranking already serves memory search |

## Risks

| Risk | Mitigation | Verification |
| --- | --- | --- |
| The model misses a skill it sees only by name | Every name stays in the instructions and search covers descriptions | Live runs on Opus 5.6 over 60 skills and three tasks with real files: the right skill was loaded in 12 of 12 runs, against 11 of 12 with the described roster |
| A view is written without reading the guide | The pointer says to call ui\_guide first, validate\_ui lists every problem, and the end-of-turn guard asks for a fix | Live runs: guide, then validate, then a valid view in 3 of 3 |
| A server publishes hundreds of skills | At most 300 names are listed, and the section says how many more search can find | src/shared/kanna-system-prompt.ts |

## Verification

| Check | Result |
| --- | --- |
| bun run test on the prompt, memory, MCP skill, generative UI and peer tool suites | all pass |
| bun run check, bun run check:arch | exit 0 |
| c3x check | exits 0 |
