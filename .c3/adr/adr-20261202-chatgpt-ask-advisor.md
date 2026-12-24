---
id: adr-20261202-chatgpt-ask-advisor
c3-seal: ff5e1a0d2eb75cafabb8e64206ddf7e2a4b7fbe022264b2b9e268a558405dfae
title: chatgpt-ask-advisor
type: adr
goal: Give every Kanna agent (Claude, Codex, Antigravity) an opt-in, in-process tool pair, `chatgpt_ask` and `chatgpt_list_models`, that consults GPT through OpenAI's public Responses API on the owner's ChatGPT plan via official Sign in with ChatGPT plan usage, with a `kanna chatgpt` CLI for browser consent, and no API key, no fallback and no new MCP server.
status: superseded
date: "2026-12-02"
---

## Superseded

The ChatGPT advisor was removed from Kanna: the `chatgpt_ask` and `chatgpt_list_models` tools, the `kanna chatgpt` commands, Settings → ChatGPT and the stored-account handling. This record stays as history of what was true on 2026-12-02. Kanna no longer reads `chatgpt-auth.json` and `chatgpt-host.json` in the data dir; an owner who signed in deletes both files, and signing out before the update also revokes the refresh token. ChatGPT as a client of the remote MCP server is a separate feature and is unchanged.

## Goal

Give every Kanna agent (Claude, Codex, Antigravity) an opt-in, in-process tool pair, `chatgpt_ask` and `chatgpt_list_models`, that consults GPT through OpenAI's public Responses API on the owner's ChatGPT plan via official Sign in with ChatGPT plan usage, with a `kanna chatgpt` CLI for browser consent, and no API key, no fallback and no new MCP server.

## Context

Kanna's agents had no way to ask a second model for review. OpenAI's plan usage for open-source and locally run apps (developers.openai.com/siwc/token-sharing-open-source) lets a public client sign in with PKCE on a 127.0.0.1 loopback, register via dynamic_agent_client per host, and call POST /v1/responses with store false and stream true. Kanna is a public MIT npm package run per owner, which is the eligible category; a paid or multi-user hosted Kanna is not covered without OpenAI approval. Kanna's tools reach providers through two registries: the in-process SDK MCP server (c3-226) for Claude and the Codex dynamic tools plus AgentToolsBridge (c3-249) for Codex and Antigravity. The existing MCP OAuth stores tokens in settings.json at the default umask, so it is not a fit for these credentials. Design and evidence: https://github.com/cuongtranba/kanna/blob/b30773b3/docs/superpowers/specs/2026-12-02-chatgpt-ask-design.md.

## Decision

Add src/server/chatgpt as one deep module behind a ChatGptAdvisor facade: a 0600 atomic credential store (chatgpt-host.json for the host ID, chatgpt-auth.json for profiles keyed by issued client_id and sub), sign-in with PKCE S256, state, nonce and jose ID-token verification against the published JWKS, a required chatgpt.tokens.use.direct scope, refresh serialized per profile with createKeyedLanes, revoke on logout, model discovery from GET /v1/models, and a streaming Responses client that reports completed only on response.completed and maps every other end to a typed failure without retry or partial answers. chatgpt-tools.ts owns names, descriptions and zod input and emits both the Claude SDK tool list and the Codex dynamic specs, so kanna-mcp.ts and peer-tools.ts each gain one spread. Tools are listed only while the selected profile holds plan usage, read synchronously from the credential file at list time. The loopback catcher from #1585 is generalized with a path and page renderer instead of adding a second listener. A separate stdio MCP server was rejected because the in-process transports already reach every provider. Parent Delta: none; the c3-226 and c3-249 responsibilities already cover publishing Kanna tools to each provider.

## Affected Topology

| Entity | Type | Why affected | Evidence | Governance review |
| --- | --- | --- | --- | --- |
| c3-0 | system | N.A - ancestor named only to complete the top-down descent | c3-0#n3@v1:sha256:c9f10a833b3e499d1329f9637c65ac8e7c7b9f78b6210e91ff3f44b8d31e38bc | none |
| c3-2 | container | N.A - ancestor named only to complete the top-down descent | c3-2#n12658@v1:sha256:87984e312939cc03eed326c220cafc5c1bc82c40e789678100477a162a4901ce | none |
| c3-226 | component | Hosts the new chatgpt tools in the in-process MCP server and owns src/server/chatgpt plus the generalized loopback catcher | c3-226#n13965@v1:sha256:36ed55bf289ccb36dda2e5754700673eff77f3c112189b6daf666c194138856d | chatgpt-mcp.test.ts discovers and calls the tools through a real MCP client |
| c3-249 | component | Codex and Antigravity receive the chatgpt tools through createCodexKannaTools and AgentToolsBridge | c3-249#n15226@v1:sha256:c7eeb7d3718edd7ba14344e59b64960deb60f759db9bf15a59b8a6d27eda0eba | chatgpt-mcp.test.ts drives initialize, tools/list and tools/call on the bridge |

## Compliance Refs

| Ref | Why required | Evidence | Action |
| --- | --- | --- | --- |
| ref-local-first-data | ChatGPT credentials and the host ID are local files in the Kanna data dir, never a remote store | ref-local-first-data#n16059@v1:sha256:6b71d8a9c2f48d47b9acda0a867f9936d76727141dc2efbbdfead90101e7fd49 | comply |
| ref-side-effect-adapter | fs reads and writes stay in secret-json-store.adapter.ts and the loopback listener in chatgpt-callback.adapter.ts; logic takes injected fetch and stores | ref-side-effect-adapter#n16124@v1:sha256:d97da3a35cbbfc743202e4b37a53c5ae837c6f8c802bdd22685991e0bfe439ee | comply |
| ref-strong-typing | Tool input, token responses, JWKS, SSE events and stored profiles are parsed with zod into named types | ref-strong-typing#n16163@v1:sha256:390cd8fee6d22c17530c1b9551d02cbd40ea33c56574b7ebc313f21961a707af | comply |
| ref-tool-hydration | The new tools return plain text results through ok and fail, so no new transcript tool kind is needed | ref-tool-hydration#n16196@v1:sha256:376e5fee261bd3b463633f19523020439854d9bd11ddc28ff5cffe12d8ed485e | review |

## Compliance Rules

| Rule | Why required | Evidence | Action |
| --- | --- | --- | --- |
| rule-colocated-bun-test | The chatgpt tests sit next to the module and run on vp test | rule-colocated-bun-test#n16295@v1:sha256:48dcb9602c7cfb6e2a8b3933fc13f87f51f51520d2d99aaa9ab9569233ccff2b | comply |
| rule-strong-typing | No any, no casts and no unknown in the new production code | rule-strong-typing#n16357@v1:sha256:7e110467821b764c655f13db69c1331592e23c71af38ac5825037c97b15ea180 | comply |

## Risks

| Risk | Mitigation | Verification |
| --- | --- | --- |
| A rotated refresh token is replayed by a concurrent call | Refresh runs in a per-profile lane that re-reads the store | chatgpt-auth.test.ts concurrent asks refresh exactly once |
| Tokens leak into results or logs | No token in schemas or results; provider text truncated and JWT-shaped strings and the live token redacted | chatgpt-mcp.test.ts asserts no token string in any output |
| Billable calls repeated or paid by an API key | No retry and no API-key path in the module | chatgpt-ask.test.ts ineligible account sends one request |
| Use on a hosted multi-user Kanna without OpenAI approval | Opt-in per instance by owner sign-in; documented limit in the wiki guide | wiki guides/user/chatgpt-advisor.md |

## Verification

| Check | Result |
| --- | --- |
| bun run test src/server/chatgpt | all chatgpt suites pass |
| bun run test | full suite passes |
| bun run check and bun run check:arch | pass |
| Live sign-in and completed inference with the owner's account | pending owner sign-in |
