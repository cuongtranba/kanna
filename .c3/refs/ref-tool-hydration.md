---
id: ref-tool-hydration
c3-version: 4
c3-seal: b9c3f0d856bc656f5880b295b393c866d4300d70cc01312ee09f1269759f1728
title: Tool Call Hydration
type: ref
goal: 'Provider tool calls (Read, Edit, Bash, plan, diff, ...) are normalized into unified transcript entries before rendering: Claude calls by src/shared/tools.ts, Codex and Antigravity calls by their own translators.'
---

# tool-hydration

## Goal

Provider tool calls (Read, Edit, Bash, plan, diff, ...) are normalized into unified transcript entries before rendering: Claude calls by src/shared/tools.ts, Codex and Antigravity calls by their own translators.

## Choice

normalizeToolCall maps a call input and hydrateToolResult its result, both in shared/tools.ts; messages-renderer selects renderer by kind; each provider adapter emits normalized entries before they are persisted.

## Why

Renderers stay simple and exhaustive; adding a tool is one shared normalization + one UI renderer; provider-agnostic by construction.

## How

| Guideline | Example |
| --- | --- |
| Hydration never throws — unknown tools map to generic entry | fallback branch in tools.ts |
| No provider branching in renderers | messages-renderer dispatches on kind only |
| Icons and labels live in one client module, not in each renderer | src/client/lib/toolPresentation.ts |
