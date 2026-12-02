# ChatGPT advisor over MCP (`chatgpt_ask`): design

Status: Phase 0 complete (2026-12-02); isolated MVP approved for implementation on
branch `feat/chatgpt-ask-mcp`. No deployment, no merge without the owner.
Source handoff: [2026-12-02-chatgpt-outbound-mcp-handoff.md](2026-12-02-chatgpt-outbound-mcp-handoff.md).

## Direction

Kanna agent → Kanna's own agent tools → OpenAI public Responses API, paid by the owner's
ChatGPT plan through official "Sign in with ChatGPT" (SIWC) plan usage. It is **not** the
inbound ChatGPT → Kanna integration (`src/server/remote-mcp/`, Better Auth), **not** a primary
model provider, and has **no** access to ChatGPT conversations, memory, GPTs or app context.

## Phase 0: eligibility evidence (fetched 2026-12-02)

| Question | Official answer | Source |
| --- | --- | --- |
| Who may use plan usage | Open-source projects, personal projects that run locally, and selected private apps; paid or remotely hosted apps must join the waitlist first | cookbook `sign-in-with-chatgpt`; `token-sharing-open-source` overview ("complete the interest form") |
| Which users | ChatGPT Plus and Pro; Plus shares one five-hour limit across all apps using the plan; per-app limits in ChatGPT Settings → Usage | cookbook; `profiles-and-sessions` |
| Client registration | `client_id=dynamic_agent_client` + `agent_name_hint` + `ext_agent_host_id` on first sign-in; keep the issued `oaiapp_…` `client_id` per account; no secret, no API key | `sign-in` |
| Endpoints | issuer `https://auth.openai.com`; authorize `/api/accounts/authorize`; token `/api/accounts/oauth/token`; revoke `/api/accounts/oauth/revoke`; JWKS `/.well-known/jwks.json`; RS256 | `https://auth.openai.com/.well-known/openid-configuration` |
| Scopes, resource, redirect | `openid profile email offline_access resource.invoke chatgpt.tokens.use.direct`; `resource=https://api.openai.com/v1`; `http://127.0.0.1:<port>/…` (`localhost` rejected; exact match at exchange) | `sign-in` |
| Plan-use proof | ID token signature (JWKS), `iss`, `aud`=issued client_id, `exp`, `nonce`; `sub` is the identity; granted scopes must contain `chatgpt.tokens.use.direct` | `sign-in`, `errors-and-recovery` |
| Tokens | access 1 h; refresh 30 d, rotated on every refresh; serialize refreshes; store 0600, atomic, never logged | `token-reference`, `profiles-and-sessions` |
| Models | `GET https://api.openai.com/v1/models` → `models[]`, keep `visibility == "list"`, use `slug` | `models-and-inference` |
| Inference | `POST https://api.openai.com/v1/responses`, `store:false`, `stream:true`, success only on `response.completed`, SDK retries disabled | `models-and-inference` |
| Unsupported | `max_output_tokens`, `temperature`, `previous_response_id`, `metadata`, `user` …; hosted MCP, file search, image generation, code interpreter, computer use, `tool_search`; system message items | `preview-limitations` |
| Self-hosted VM | Persist the VM's own host ID, sign in locally, copy the credential file over SSH, VM refreshes; per-host attribution and revocation of transferred sessions not yet available | `self-hosted-vms` |

### Deployment classification

- Kanna is a public, MIT-licensed repository published free on npm (`@cuongtran001/kanna`).
  Each person installs and runs their own instance; the remote surface is single-owner
  (`OWNER_EMAIL`). That is the **open-source / locally run** category: eligible without
  approval.
- The owner's **private self-hosted VM** is covered by the documented transfer flow.
- **Not covered:** offering a Kanna instance as a paid or remotely hosted service to other
  people. That needs OpenAI approval first. The feature therefore stays per-instance,
  per-owner, opt-in and off by default.
- **Unverified until the owner signs in:** whether this owner's account and workspace has plan
  usage enabled, and which model slugs it lists. Live end-to-end is pending on that.

## Current architecture (repo evidence)

- Agent tools reach providers by three transports, two registries:
  Claude via `createKannaMcpServer` (`src/server/kanna-mcp.ts`, in-process SDK MCP server);
  Codex via `CodexKannaTools` dynamic tools (`src/server/peer-messaging/peer-tools.ts`,
  main scope only); Antigravity via `AgentToolsBridge` (`src/server/agent-tools-bridge.ts`,
  loopback JSON-RPC MCP with a per-chat bearer grant) serving the same `CodexKannaTools`.
- Outbound OAuth today exists only for custom MCP servers (`mcp-oauth.adapter.ts`), whose
  tokens live in `settings.json` at the default umask. The loopback catcher
  (`mcp-oauth-callback.adapter.ts`, #1585) binds `127.0.0.1` and is reusable.
- `createSecretJsonStore` (`secret-json-store.adapter.ts`) is the 0600 atomic store.
- No first-party code reads Codex's `auth.json` or reuses Codex client IDs. Kanna stays that way.
- Kanna is single-owner: no per-user accounts reach a tool call. "Bound to the authorized
  account" means bound to this instance's owner and to the one selected ChatGPT profile.

## Decision

Selected transport: **in-process tools on the existing transports**, no new stdio server.

```mermaid
flowchart LR
  subgraph Agents["Kanna agents"]
    C["Claude: in-process SDK MCP server"]
    X["Codex: app-server dynamicTools"]
    A["Antigravity: AgentToolsBridge /agent-tools/mcp"]
  end
  T["chatgpt tool set: chatgpt_ask, chatgpt_list_models"]
  ADV["ChatGPT advisor: profiles, refresh lane, ask"]
  ST[("chatgpt-host.json + chatgpt-auth.json, 0600")]
  CLI["kanna chatgpt login, status, select, logout"]
  CB["loopback catcher 127.0.0.1:1457/auth/callback"]
  AUTH["auth.openai.com: authorize, token, revoke, JWKS"]
  API["api.openai.com/v1: GET models, POST responses"]
  C --> T
  X --> T
  A --> T
  T --> ADV
  ADV --> ST
  ADV --> API
  ADV --> AUTH
  CLI --> CB
  CLI --> ADV
  CB --> ADV
```

1. **One tool module, two registries.** `src/server/chatgpt/chatgpt-tools.ts` owns the names,
   descriptions and zod input, and produces both the Claude SDK tool list (generic `tool`
   factory, like `buildPeerToolList`) and the Codex/agy `{specs, call}` pair. `kanna-mcp.ts`
   and `peer-tools.ts` each gain one spread.
2. **Opt-in by sign-in.** Tools are listed only while the selected profile is connected with
   `chatgpt.tokens.use.direct` granted. The check is a cheap synchronous read of the 0600
   credential file at tool-list time, so it follows login and logout without a restart and
   is off by default.
3. **Consent step is a CLI command** (`kanna chatgpt login|status|select|logout`). It opens the
   system browser through the existing `openUrl`, catches the redirect with the existing
   loopback catcher generalized with a path and a page renderer, and never asks for a pasted
   secret. The same command on a laptop produces the file a private VM imports.
4. **Credentials** live in `<dataDir>/chatgpt-host.json` (the host ID, never overwritten by an
   import) and `<dataDir>/chatgpt-auth.json` (profiles keyed by issued client_id + `sub`,
   tokens replaced together), both through `createSecretJsonStore` (0600, atomic rename).
5. **Refresh** is single-flight per profile with `createKeyedLanes`, re-reading the store inside
   the lane so a rotated refresh token is never replayed. Terminal refresh errors clear the
   tokens and keep the registration; network and 5xx keep everything.
6. **Inference** sends only `model`, `input` (one user message), `store:false`,
   `stream:true`. No tools, no unsupported fields, no retry, no API-key fallback. The result
   is `completed` only after `response.completed`; `failed`, `incomplete`, `error`,
   disconnect, timeout (default 300 s, needed because Codex and agy calls carry no abort
   signal) and cancellation (Claude's `extra.signal`) are errors and never return partial text
   as an answer.
7. **Stateless.** No conversation reference in the MVP: no Kanna session abstraction offers a
   bounded GPT history cheaply, and the plan route forbids `previous_response_id`. The calling
   agent includes the context it wants in `prompt`.
8. **Egress.** `prompt` is capped at 100,000 characters. The tool description tells the agent
   not to send secrets. The call is visible in the transcript and subject to the provider's
   own tool permissions (for example a Claude Code `deny` rule on `mcp__kanna__chatgpt_ask`).
   GPT output is returned as text only; it is never executed and GPT gets no tools, so there
   is no recursive delegation.
9. **Redaction.** No token appears in a tool schema, result, log line or URL except the
   authorize URL's documented `id_token_hint`, which is never logged. Provider error text is
   truncated and stripped of JWT-shaped strings before it reaches a result.

### Error mapping (tool result `status`)

| Condition | status | Retry |
| --- | --- | --- |
| no selected profile, or tokens cleared | `not_connected` | sign in |
| `chatgpt.tokens.use.direct` not granted | `plan_usage_disabled` | `kanna chatgpt login` again |
| terminal refresh error | `reauth_required` | sign in |
| 403 `subscription_sharing_user_not_eligible` | `not_eligible` | no |
| 429 / `subscription_sharing_usage_limit_exceeded` | `usage_limit` + ChatGPT usage settings link | no |
| 503 / `*_unavailable` | `unavailable` | caller decides later; no automatic retry |
| 400 `subscription_sharing_unsupported_capability` | `unsupported` with `param` | no |
| other HTTP error | `http_error` with status, code, request id | no |
| `response.failed` / `error` event | `failed` | no |
| `response.incomplete` | `incomplete` with reason | no |
| stream closed before a terminal event | `disconnected` | no |
| timeout / abort | `timed_out` / `cancelled` | no |
| refresh outage, `invalid_client`, malformed models list, network error | `error` (credentials kept) | no |

## Provider coverage

| Provider | Path | Covered |
| --- | --- | --- |
| Claude | in-process SDK MCP server (`mcp__kanna__chatgpt_ask`), main chats and subagents | yes |
| Codex | app-server `dynamicTools`, main scope only (existing Kanna limit for every Kanna tool) | yes, main scope |
| Antigravity (agy) | `AgentToolsBridge` MCP over loopback HTTP | yes |
| Custom Anthropic-compatible endpoints, OpenRouter | run through the Claude path | yes |

## Owner actions

1. Run `kanna chatgpt login` on the machine with a browser, approve plan usage.
2. For a private VM: run `kanna chatgpt status` on the VM once (creates its host ID), then copy
   `chatgpt-auth.json` over SSH into the VM's data dir.
3. Do not expose this on a paid or multi-user hosted Kanna until OpenAI approves it.
