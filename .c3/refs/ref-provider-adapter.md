---
id: ref-provider-adapter
c3-version: 4
c3-seal: 04208a1161892ba96e742fbb6c7be3bffd7f26135bdf2ab628196baa43a96739
title: Provider Adapter
type: ref
goal: Normalize Claude Agent SDK, Codex App Server and Antigravity into one transcript + tool-call model so the UI never branches on provider.
---

# provider-adapter

## Goal

Normalize Claude Agent SDK, Codex App Server and Antigravity into one transcript + tool-call model so the UI never branches on provider.

## Choice

agent-coordinator owns turn lifecycle. provider-catalog normalizes model/effort/fast-mode per provider. codex-app-server adapts Codex JSON-RPC and antigravity-acp adapts Antigravity over ACP. quick-response tries the configured OpenAI-compatible provider when enabled, then Claude Haiku, then Codex.

## Why

Users switch providers mid-chat; transcript must stay unified. Isolating adapters keeps the rest of the server provider-agnostic.

## How

| Guideline | Example |
| --- | --- |
| Transcript types live in shared/transcript-types.ts, not per provider | TranscriptEntry is one union |
| Tool calls become one NormalizedToolCall union | unified icon/label regardless of provider |
| Provider-specific quirks stay inside its adapter file | codex-app-server-protocol.ts |
