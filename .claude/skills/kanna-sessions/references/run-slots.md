# A run needs a slot before it starts

`RunScheduler` (`src/server/run-scheduler/`) is the only gate between a queued
message and a turn. `sendCommand` starts directly when `startNow` admits the run
and queues otherwise; every other start goes through `startNext`, which re-reads
the queue at admission. Occupancy is derived from `startingTurns`, `activeTurns`
and self-waking sessions, never counted, so a slot cannot leak: a new way for a chat
to work must show up in `liveChatRuns` (`chat-runs.ts`). Any wait on a person,
another chat or a subagent wraps itself in `runs.whileBlocked`, which releases the
slot and returns first in line. A new way to start a turn sets `runOrigin`: a
missing origin is an automatic run and cannot use the slots kept for typed chats.

Quota comes from `RunQuotas` (`src/server/run-quotas/`): one reader per harness, at
most every five minutes, only when an automatic or cloud run asks. No figure means no
hold; never fill one in. ADR `adr-20261229-run-environments`.
