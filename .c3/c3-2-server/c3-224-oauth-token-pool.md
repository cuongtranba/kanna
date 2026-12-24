---
id: c3-224
c3-seal: 9f395192d7272ea2dfb969e969ecd53bfc5a5db61b247bbe04ba1ae5a3c24f96
title: oauth-token-pool
type: component
category: feature
parent: c3-2
goal: 'Own the multi-token Anthropic OAuth pool: pick the right token per chat turn, prevent two chats from sharing one token, mark tokens limited/errored on detection, and surface a structured refusal when no token is usable.'
uses:
    - ref-local-first-data
    - ref-strong-typing
    - rule-colocated-bun-test
    - rule-strong-typing
---

# oauth-token-pool

## Goal

Own the multi-token Anthropic OAuth pool: pick the right token per chat turn, prevent two chats from sharing one token, mark tokens limited/errored on detection, and surface a structured refusal when no token is usable.

## Parent Fit

| Field | Value |
| --- | --- |
| Container | c3-2 (server) |
| Parent Goal Slice | "Drive multi-provider agent turns through a single coordinator" — sub-system covers Claude OAuth quota across multiple subscription accounts |
| Category | feature |
| Lifecycle | Single instance constructed at server boot, injected into AgentCoordinator and quick-response |
| Replaceability | Replaceable provided pickActive/pickEphemeral/markLimited/markError/describeUnavailability contract preserved |

## Purpose

Maintains an in-memory refcounted reservation index (Map<tokenId, Set<chatId>>) plus the token state machine over the OAuth tokens persisted in app settings under `claudeAuth.tokens`. Selects an eligible token for each spawn via `pickActive(chatId)` with cap-aware spread-load semantics: per-token `maxConcurrent` (any integer at or above 1; no upper bound — the operator owns the rate-limit policy) admits up to N concurrent chats on the same token, defaulting to `ClaudeAuthSettings.concurrencyDefault` when omitted. `markLimited` / `markError` clear the token's owner set. Rotation in `claude-session-error-handler.ts` then moves only the chat whose own turn failed; owners that fail on the same token within the dedupe window rotate with a stagger, and an owner that has not failed is not told and keeps its session until its own next request fails (the concurrency cap comes from `adr-20260522-oauth-token-share-cap`, whose 1–5 range is lifted by `adr-20260812-unbound-oauth-token-concurrency`; the respawn of every owner it planned was never built, see `adr-20261223-remove-unused-token-pool-methods`). Classifies why each token is unusable via `describeUnavailability(chatId)` for the refusal UI, naming every chat in the multi-owner case. Non-goals: the OAuth login flow itself (handled in settings UI), the launch-password gate (c3-203), persistent token storage (delegated to app-settings under c3-204 / c3-206 boundary), event sourcing — pool state is settings-backed by design because tokens are user secrets, not derivable from the event log.

## Foundational Flow

| Aspect | Detail | Reference |
| --- | --- | --- |
| Precondition | At least one OAuth token configured via settings UI; tokens shape OAuthTokenEntry | c3-116 |
| Input — paths | Reads/writes claudeAuth.tokens via app-settings under ~/.kanna/data | c3-204 |
| Internal state | reservedBy Map<tokenId, Set<chatId>> in-memory only; resets on restart | c3-2 |
| Initialization | Constructed once at server boot with readTokens + writeStatus closures over app-settings | c3-202 |

## Business Flow

| Aspect | Detail | Reference |
| --- | --- | --- |
| Outcome | Claude turns run on the right subscription account; rate-limit on one token rotates to the next without user intervention | c3-210 |
| Primary path | pickActive(chatId) → markUsed → withPoolCredential strips CLAUDE\_CODE\_OAUTH\_TOKEN, ANTHROPIC\_API\_KEY and ANTHROPIC\_AUTH\_TOKEN, then spawns with CLAUDE\_CODE\_OAUTH\_TOKEN for an OAuth token (sk-ant-oat or no sk-ant- prefix) or ANTHROPIC\_API\_KEY for an Anthropic API key (any other sk-ant- prefix), plus ANTHROPIC\_BASE\_URL when the picked entry declares one | c3-210 |
| Alternate — rotation | Rate-limit/auth-error detected → markLimited/markError drops reservation → pickActive picks next → token_rotation auto_continue event | c3-210 |
| Failure — refusal | No usable token + pool non-empty → OAuthPoolUnavailableError is caught in startTurnForChat and persisted to the chat transcript as a kind:"result", subtype:"error" entry whose result body is the describeUnavailability output (chat references rendered as /chat/<id> markdown links). Replaces the prior throw → commandError banner path, which flickered when the next snapshot tick wiped commandError. | c3-114 |

## Governance

| Reference | Type | Governs | Precedence | Notes |
| --- | --- | --- | --- | --- |
| ref-local-first-data | ref | Pool reads/writes token secrets via app-settings under ~/.kanna/data only | must follow | A token goes only to Anthropic or to the baseUrl declared on its own entry |
| ref-strong-typing | ref | OAuthTokenEntry, TokenStatusPatch, TokenUnavailability, EphemeralLease must stay precisely typed at the chat/agent boundary | must follow | No any in pool API |
| rule-strong-typing | rule | Boundary types enforced lint-level | must follow | Patch payload is Partial<Pick<...>>, not Record<string, unknown> |
| rule-colocated-bun-test | rule | oauth-token-pool.test.ts sits next to oauth-token-pool.ts | must follow | Existing test covers state machine + reservation + refusal |
| adr-20260519-split-oauth-pool-from-auth | adr | Decision to extract this component from c3-203 | must follow | Establishes parent fit and code-map ownership |

## Contract

| Surface | Direction | Contract | Boundary | Evidence |
| --- | --- | --- | --- | --- |
| pickActive(reservedFor?) | OUT | Returns the LRU-eligible token for caller, binds reservation under refcounted Set<chatId>. A token admits up to tokenCap(token) distinct chats (per-token maxConcurrent or ClaudeAuthSettings.concurrencyDefault, routed through the shared clampTokenConcurrency — rounded, floored at 1, no ceiling). Re-entrant pickActive returns the caller's already-owned token; otherwise spreads load by owner-count ASC then LRU. Revives expired-limited tokens. Null when none eligible. The returned entry also carries the token's OPTIONAL baseUrl, the Anthropic endpoint that credential authenticates against; callers narrowing this port must carry it beside the token, since the endpoint belongs to the credential and one pool may hold both direct and proxied tokens. Absent baseUrl means the spawn inherits whatever ANTHROPIC_BASE_URL is ambient. | c3-210 | src/server/oauth-pool/oauth-token-pool.ts |
| pickEphemeral() | OUT | Returns EphemeralLease under synthetic key so concurrent ephemeral callers (quick-response) do not collide. Counts against the picked token's cap; release() frees the slot. | c3-213 | src/server/oauth-pool/oauth-token-pool.ts |
| markLimited(id, resetAt) | IN | Marks token limited until resetAt; clears the local owner set. The caller needs no prior step. Rotation calls it once per dedupe window, for the first chat whose turn reports the limit; the other owners are not notified. | c3-210 | src/server/oauth-pool/oauth-token-pool.ts |
| markError(id, message) | IN | Marks token errored (401); clears the local owner set, so a token restored in settings does not count the chats that held it before. Called on the same terms as markLimited. | c3-210 | src/server/oauth-pool/oauth-token-pool.ts |
| markUsed(id) | IN | Updates lastUsedAt. Disabling or re-enabling a token is a settings write, which the pool reads as token status. | c3-116 | src/server/oauth-pool/oauth-token-pool.ts |
| release(reservedFor) | IN | Drops the caller from every token's owner set; deletes a set entry when empty. Refcounted across cap-shared tokens. | c3-210 | src/server/oauth-pool/oauth-token-pool.ts |
| describeUnavailability(reservedFor?) | OUT | Returns per-token TokenUnavailability reasons. When at cap, reason "reserved" carries byChatIds: string[] (the full owner list) and ownedBySelf for self-aware UI. | c3-210 | src/server/oauth-pool/oauth-token-pool.ts |
| hasAnyToken / hasUsable / earliestUnlimit | OUT | Read-only probes for spawn-gate, schedule, and refusal logic. hasUsable honors the same cap-aware eligibility predicate as pickActive (TOCTOU closed). | c3-210 | src/server/oauth-pool/oauth-token-pool.ts |

## Change Safety

| Risk | Trigger | Detection | Required Verification |
| --- | --- | --- | --- |
| Cap exceeded by concurrent picks | Edits to isEligible / pickActive admit more than tokenCap(token) chats | New chat returns a token already at cap | bun run test src/server/oauth-pool/oauth-token-pool.test.ts (cap-admit + cap-reject cases) |
| TOCTOU between hasUsable preflight and pickActive | Eligibility predicate diverges between read-only and mutating paths under cap-aware logic | Refusal banner appears but pickActive would succeed (or vice versa) | bun run test src/server/oauth-pool/oauth-token-pool.test.ts — hasUsable/pickActive parity tests |
| Expired-limited token never revived | Revive logic skipped post-sort | Token remains limited past limitedUntil and never picked again | bun run test src/server/oauth-pool/oauth-token-pool.test.ts — revive test |
| Refcount leak — release frees a slot still in use by another chat | release(chatId) clobbers entire Set instead of removing the single chat | A shared token reports fewer owners than reality; cap admits over the limit | bun run test src/server/oauth-pool/oauth-token-pool.test.ts — release refcount case |
| Rotation herd when N owners simultaneously detect limit/401 on shared token | acquireRotationSlot in claude-session-error-handler.ts does not dedupe within TOKEN_ROTATION_DEDUPE_WINDOW_MS or skips stagger application | All N respawns fire at once; cold-boot stampede; second pickActive on same chatId double-claims | Existing bun run test src/server/agent.oauth-rotation.test.ts + manual smoke (cap=2 on one token, force 401, observe staggered respawn) |
| Refusal transcript entry loses chat reference | describeUnavailability output format changes, claude-session-lifecycle.ts buildPoolUnavailableMessage drift, or renderChatLinks regex drift | ResultMessage error body missing /chat/<id> links for the multi-owner case | bun run test src/server/oauth-pool/ + src/client/components/messages/ResultMessage.test.tsx |
| Reservation pinned across restart | reservedBy persisted (it must not be) | Restart cannot pick any token until manual fix | reservedBy lives in memory only — confirmed by private readonly reservedBy = new Map(...) in oauth-token-pool.ts |

## Derived Materials

| Material | Must derive from | Allowed variance | Evidence |
| --- | --- | --- | --- |
| src/server/oauth-pool/oauth-token-pool.ts | c3-224 Contract | Internal data structures may evolve as long as Contract surfaces hold | src/server/oauth-pool/oauth-token-pool.ts |
| src/server/oauth-pool/oauth-token-pool.test.ts | c3-224 Contract (state machine + reservation + describeUnavailability) | Test names may evolve; coverage of state machine + reservation + describeUnavailability must remain | src/server/oauth-pool/oauth-token-pool.test.ts |
| claude-session-lifecycle.ts buildPoolUnavailableMessage + oauth-errors.ts OAuthPoolUnavailableError | c3-224 Contract (describeUnavailability surface) | Wording may evolve; markdown chat-link format title is fixed (UI parser); error class identity is used by the claude-turn-starter.ts catch to switch on refusal vs other failures | src/server/claude-session-lifecycle.ts buildPoolUnavailableMessage, src/server/oauth-errors.ts OAuthPoolUnavailableError |
| renderChatLinks helper + ResultMessage error body | c3-224 Contract (describeUnavailability surface) | Regex may evolve; must keep accepting /chat/<uuid> link form | src/client/components/messages/renderChatLinks.tsx, src/client/components/messages/ResultMessage.tsx, src/client/app/ChatPage/ChatTranscriptViewport.tsx |
