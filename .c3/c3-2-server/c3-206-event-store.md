---
id: c3-206
c3-version: 4
c3-seal: 8ba0d78122d57b4f9d11d7a814e0cffabaf7054793cb64ee2a0544919eb8efa6
title: event-store
type: component
category: foundation
parent: c3-2
goal: Append events to JSONL, replay on boot, compact to snapshot.json at boot when the replayed logs reach 2 MB and on every clean shutdown.
uses:
    - ref-colocated-bun-test
    - ref-event-sourcing
    - ref-local-first-data
    - rule-colocated-bun-test
---

# event-store

## Goal

Append events to JSONL, replay on boot, compact to snapshot.json at boot when the replayed logs reach 2 MB and on every clean shutdown.

## Parent Fit

| Field | Value |
| --- | --- |
| Container | c3-2 (server) |
| Parent Goal Slice | "Persist agent + chat events durably and replay them on boot" |
| Category | foundation |
| Lifecycle | Singleton per server process |
| Replaceability | Replaceable provided append/replay/compact contract preserved |

## Purpose

Owns the JSONL event logs: append-only writes, in-order replay on boot, and snapshot compaction at boot once the replayed logs total 2 MB, and at shutdown. Non-goals: projection logic, command handling, network — those live elsewhere.

## Foundational Flow

| Aspect | Detail | Reference |
| --- | --- | --- |
| Precondition | Data dir created and writable | c3-204 |
| Input — events schema | Typed event union | c3-205 |
| Input — paths | Log + snapshot file paths | c3-204 |
| Internal state | StoreState folded from events + serial write queue | c3-206 |
| Initialization | Loads snapshot.json, then replays the JSONL logs over it before serving | c3-206 |

## Business Flow

| Aspect | Detail | Reference |
| --- | --- | --- |
| Outcome | Authoritative state survives restarts and compaction | c3-2 |
| Primary path | Append to the log file → fold into state → call the tap | c3-207 |
| Override — subagent ephemeral | subagent_* and chat_tool_* events apply in-memory synchronously then enqueue a disk-only append (no second applyEvent in the chain callback); disk failure caught and logged, in-memory state remains advanced. Durable/structural events keep strict append→fold→tap. See adr-20260519-subagent-live-progress-decouple. | c3-206 |
| Alternate — replay | Boot replay rebuilds state from log + snapshot | c3-206 |
| Alternate — compact | Snapshot taken at boot when the replayed logs total 2 MB or more, or a project deletion was replayed, and at clean shutdown | c3-206 |
| Failure — write error | Surface to caller; log not advanced (structural events). Subagent ephemeral events: disk failure logged via .catch; in-memory already advanced. | c3-205 |

## Governance

| Reference | Type | Governs | Precedence | Notes |
| --- | --- | --- | --- | --- |
| ref-event-sourcing | ref | Append-only log + snapshot strategy | must follow | One log per event family, one transcript file per chat |
| ref-local-first-data | ref | Files under ~/.kanna/data | must follow | No remote replication |
| ref-colocated-bun-test | ref | Tests live next to source | must follow | event-store.test.ts |
| rule-colocated-bun-test | rule | Compliance target added by c3x wire; refine what must be reviewed or complied with before handoff. | wired compliance target beats uncited local prose | Added by c3x wire for explicit compliance review. |

## Contract

| Surface | Direction | Contract | Boundary | Evidence |
| --- | --- | --- | --- | --- |
| Typed write methods | IN | Each public method builds a typed event and commits it: append to the log, then fold into state | c3-210 | src/server/event-store.ts |
| initialize() | OUT | Loads the snapshot and replays every log in timestamp order | c3-207 | src/server/event-store.ts |
| snapshotAndTruncateLogs() | OUT | Writes snapshot.json + truncates the replayed JSONL logs; transcripts are left alone | c3-206 | src/server/event-store.ts |
| tap (EventStoreTap) | OUT | Optional slot called after applyStoreEvent for every applied event and after the transcript write for every appended entry; set by server boot after initialize so replay publishes nothing | c3-246 | src/server/event-store.ts |
| Log catalogue and route table | OUT | event-logs.ts names every log (REPLAYED_LOGS, PERIPHERAL_LOGS) and its on-disk layout; event-routes.ts maps each event family to its log and replay priority; event-store-writer.ts LogWriter serializes appends through one serial queue | c3-207 | src/server/event-routes.ts |
| Run records | IN | A queued message carries its run origin; a chat carries its run environment and its cloud run, so the line and the cloud watch survive a restart | c3-251 | src/server/event-store.ts |

## Change Safety

| Risk | Trigger | Detection | Required Verification |
| --- | --- | --- | --- |
| Lost events on crash | Write order regression | Replay yields incomplete state | bun run test src/server/event-store.test.ts |
| Snapshot/log divergence | Compact bug | Boot replays stale state | bun run check plus replay smoke against src/server/event-store.ts |
| Queued message silently drops a dispatch field | buildEnqueueMessageResult enumerating QueuedChatMessage field by field instead of spreading the caller's message; an omitted optional property is not a type error, so neither compile nor runtime signals the loss | The builder owns only id, createdAt and the defensive attachments copy and spreads the rest; a round-trip test asserts every dispatch field survives enqueue and reload | bun run test src/server/event-store-write-ops.test.ts src/server/event-store.test.ts |

## Derived Materials

| Material | Must derive from | Allowed variance | Evidence |
| --- | --- | --- | --- |
| src/server/event-store.ts | c3-206 Contract | Storage detail | src/server/event-store.ts |
| src/server/event-store.test.ts | c3-206 Contract | Test cases per surface | src/server/event-store.test.ts |

## Chat Op-Log (delta broadcast source)

`EventStore.chatOps` (`src/server/chat-op-log.ts`, pure in-memory) keeps a
per-chat monotonic `seq` + ring buffer (default 512) of `ChatOp`s.
`appendMessage` records one `entries.append` op per persisted entry (deduped
appends record nothing); `deleteChat`/prune clear the chat's log. The ring is
memory-only — durability stays with the transcript JSONL; a ring miss means
the WS subscriber falls back to a full snapshot. Parity between the snapshot
path and the ops path is enforced by `src/server/chat-ops-parity.test.ts`.

## Transcript cache

`TranscriptCache` (`src/server/event-store-messages.adapter.ts`) holds TWO
caches, both LRU over 4 chats. Page reads (`getRecentMessagesPage` /
`getMessagesPageBefore`) use the no-clone `getMessagesView` and clone only the
returned window; the public `getMessages` keeps full-clone semantics.

On the page-read path the FULL-transcript cache is seeded only when a tail read reaches BOF, so for
any transcript larger than the tail window it stays empty until a full read (`getMessages`, `idx:` paging) loads it, and one over 24 MB is never cached. The
TAIL-WINDOW cache (`getTail` / `setTail`, keyed on `(fileSize, limit)`) is what
makes a repeat read cheap in that case: the JSONL is append-only, so an
unchanged byte size proves an unchanged tail, and a `stat` replaces a full
re-read + parse (20.68 ms → 0.73 ms per `getRecentChatHistory` at 3k entries).
An append moves the size and expires the entry, so there is no invalidation to
forget — `appendText` is awaited before anything else observes the entry, so
the size always moves first. Byte size cannot detect a wholesale REWRITE
landing on the same byte count, so a writer that replaces a transcript must
call `invalidateTail` explicitly (the fork path does); `invalidate` /
`invalidateAll` clear both caches.

The recent page is bounded by BYTES as well as by `recentLimit`:
`fitLimitToByteBudget` (`history-paging.ts`, which also owns the opaque history cursors) trims the newest window to
`RECENT_PAGE_BYTE_BUDGET` (1 MB) with a floor of `MIN_RECENT_PAGE_ENTRIES`
(10). Entry count says nothing about payload size — on the real corpus a
19.1 MB transcript ships 0.85 MB while a 14.9 MB one shipped 3.89 MB and
blocked the client ~250 ms — and trimmed entries stay reachable through the
normal `hasOlder` + cursor paging.

## Transcript tail-read (cold-open fast path)

Cold `getRecentMessagesPage` (cache miss, non-legacy) serves the window via
`readTranscriptTail` — backward byte-slice reads (`StorageBackend.sizeSync` /
`readSliceSync`) growing until it holds more than `limit` entries, meets the byte budget, or reaches BOF.

> > Older paging uses opaque `byte:<offset>` cursors
> > (`idx:` cursors keep working on the warm/full path). Cross-page
> > `context_window_updated` coalescing stays exact via a sentinel parse of the
> > newer page's first line. When the tail reaches BOF the complete transcript
> > is promoted into the FULL cache WITH messageId dedup seeding. A PARTIAL tail
> > is never promoted there and never touches the dedup set (resume safety),
> > but it IS kept in the separate tail-window cache — that cache holds parsed
> > entries only, seeds no dedup state, and so cannot affect resume.
