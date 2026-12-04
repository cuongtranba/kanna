---
id: adr-20261204-claude-auto-compact-window
c3-seal: 3c728901f41a5f92c58a77b23dea9dedc4c27cdbc527957724fc01dc20b3c7a2
title: claude-auto-compact-window
type: adr
goal: Give Claude chats an app-level Auto-compact window setting, "auto" by default as Claude Code recommends, and make the context meter measure against the point where the CLI actually compacts instead of the model's full context window.
status: proposed
date: "2026-12-04"
---

## Goal

Give Claude chats an app-level Auto-compact window setting, "auto" by default as Claude Code recommends, and make the context meter measure against the point where the CLI actually compacts instead of the model's full context window.

## Context

Claude Code 2.1.334 changed auto-compact's per-model default to about 400K tokens on most 1M models and offers an Auto-compact window choice (auto, 100K to 1M) in its own /config. Kanna sent no auto-compact setting, so users could not choose one, and the meter divided by the model window (1,000,000 for a [1m] pick): a chat compacting near 400K read about 40%. The pinned SDK 0.3.332 (CLI 2.1.332) supports a top-level `autoCompactWindow` in the flag-layer `settings` option, and `Query.getContextUsage()` reports `autoCompactThreshold`, the token count at which the CLI compacts. Measured live on claude-opus-5-5[1m] with CLI 2.1.332: auto gives a 1,000,000 window and a 967,000 threshold; `settings.autoCompactWindow: 600000` gives a 600,000 window and a 567,000 threshold, the same as `modelSettings` keyed for the model. The client composer replaces `maxTokens` with the staged model's window, and the proactive compact check derives its own threshold from `maxTokens`, so `maxTokens` cannot carry the compaction point.

## Decision

`AppSettingsSnapshot.claudeAutoCompactWindow` is "auto" or a whole 100K step from 100000 to 1000000; `src/shared/settings/claude-auto-compact-window.ts` owns the choices and the guard, and `app-settings-claude-session.ts` normalises both Claude session settings, an unknown value falling back to "auto" with a warning. The spawner and the subagent starter read it at spawn through `claudeAutoCompactWindowOf`; "auto" sends nothing, so the CLI keeps its tuned window, and a number is merged with the Code Mode env into one flag-layer `settings` object. Like Code Mode it is not part of the respawn fingerprint. `ContextWindowUsageSnapshot` gains an optional `autoCompactThreshold`, and `maxTokens` keeps meaning the model window. The harness stream reads `getContextUsage({ detail: "summary" })` on the init message and after each result without blocking the stream, and stamps the last reported threshold on every usage snapshot; before the CLI answers, a configured window capped at the model window stands in. The meter's limit is the threshold when one is reported and no larger than the model window, and the model window stays visible as secondary text. Proactive compact compares used tokens with a reported threshold directly and keeps its model-window formula otherwise. Rejected: sending `modelSettings` keyed for the model, which could replace a user's own per-model entries and misses a model switched mid-session; overloading `maxTokens`, which the composer's staged override and proactive compact would both misread.

## Affected Topology

| Entity | Type | Why affected | Evidence | Governance review |
| --- | --- | --- | --- | --- |
| c3-210 | component | Session start merges the window into the flag settings, the spawner and subagent starter pass it, the harness stream reads the CLI threshold and proactive compact uses it | c3-210#n13247@v1:sha256:ca6753652cc74facb772fe9c0b2c181c8ccf8285292b29d8bde2240ded58671b "Drive turn lifecycle across providers: start/cancel/resume Claude + Codex sessions, emit normalized transcript events." | ref-provider-adapter: the threshold is an optional usage field, so Codex and Antigravity snapshots are unchanged |
| c3-301 | component | AppSettingsSnapshot, AppSettingsPatch and ContextWindowUsageSnapshot gain fields with their zod schemas | c3-301#n15409@v1:sha256:f052cf0299d7d5dbfada18fbbf1a7e952442b4016787c6c30723382112309b38 "Declare core domain types (projects, chats, turns, transcript entries, provider catalog shape) shared by client and server." | ref-strong-typing: schema and interface carry each field |
| c3-116 | component | The Providers settings branch gains an Auto-compact window row | c3-116#n12191@v1:sha256:96184f28a16b15d205286ed2fbf21a17c8e00f707bac796faaeb2170221cfc73 "Expose user settings: provider keys, theme, typography scale, keybindings, chat preferences, notifications, data location." | kanna-react-style: the write goes through runPendingAction and renders its pending state |
| c3-115 | component | The context meter measures against the auto-compact threshold and shows the model window | c3-115#n12137@v1:sha256:55ff85bd7e08123ceb990d355fef4d00d2c8d3638acd072d817d80d3383ef86f "Provide the composer and chat chrome: input dock, provider/model/effort pickers, attachment controls, queued message alignment." | rule-zustand-store: no new store |
| c3-202 | component | App settings normalisation delegates both Claude session settings to one module | c3-202#n12808@v1:sha256:2e868029505a294cb79ac3750f443e489fdca9fb37d30d865fbfc0e47ac582e0 "Serve HTTP (static + API) and upgrade to WebSocket; attach auth gating; expose `/health`." | module line budget unchanged |

## Verification

| Check | Result |
| --- | --- |
| bun run test on the session start, spawner, subagent wiring, harness stream, app settings, proactive compact, context window and meter tests | pass |
| bun run check, bun run check:arch, bun run lint:limits, bun run lint:usestate | exit 0 |
| c3x check | exits 0 |
