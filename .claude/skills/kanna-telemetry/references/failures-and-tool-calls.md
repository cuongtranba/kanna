# Turn failure kinds and tool-call timing

Read this before changing `turn-metrics.ts` or `tool-call-meter.ts`, or when a
Grafana question is "why do turns fail" or "which tool is slow or failing".

**`failure_kind` — why a turn failed, as a closed vocabulary.** Only failed turns
carry it. `classifyTurnFailure` (`turn-metrics.ts`) prefers the Codex error tag
(`ActiveTurn.codexErrorInfo`, stashed beside `usage`) and otherwise REUSES the
existing owners: the `rate_limit` / `auth_error` labels from
`claude-turn-failure.ts`, `isAuthErrorText`, `isPromptTooLongMessage`,
`isUnresumableSessionMessage`, `OAUTH_POOL_UNAVAILABLE_PREFIX` and
`STREAM_ENDED_WITHOUT_RESULT_REASON`. Add a new kind there, never a raw message
as a label. `empty_result` (empty text or the "Turn failed" fallback) is the
largest real bucket: a Claude result with `is_error` and no text.

**Tool calls — `kanna.tool_call.duration_ms`.** `ToolCallMeter`
(`tool-call-meter.ts`) pairs each `tool_call` with its `tool_result` by
`toolId` from the entries' own `createdAt`, and the turn's `result` entry flushes
anything still pending as `outcome="unfinished"`. One meter per drain run, at the
only three places provider entries flow: `runTurn`, `runClaudeSession` and the
subagent `drainOneTurn` (`scope="subagent"`). Never hook
`EventStore.appendMessage` instead: imports and live tails write there too.
**The `tool` label is a privacy boundary:** it is the closed `toolKind`, an MCP
call keeps its name only for Kanna's own server, and every other MCP server is
`mcp`, because the collector is shared by every install. Its duration includes
time spent waiting for a user approval. `TOOL_CALL_DURATION_BUCKETS_MS` (10 ms to
30 min) has its own view; tools are sub-second, so `DURATION_BUCKETS_MS` would
put them all in the first bucket.

## Queries

```promql
sort_desc(sum by (job, failure_kind, model) (increase(kanna_turn_duration_ms_count{outcome="failed"}[7d])))
sort_desc(sum by (tool, outcome) (increase(kanna_tool_call_duration_ms_count[7d])))
histogram_quantile(0.95, sum by (tool, le) (rate(kanna_tool_call_duration_ms_bucket[1d])))
```
