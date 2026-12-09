---
target: c3-234
scope: insert
base: c3-234#n14681@v1:sha256:1bce11b3022f219d2f3c539a1aab1544e8d477823f007246bb6d2836601b1bfa
---
| ToolCallMeter / TOOL_CALL_DURATION_MS | OUT | One meter per provider drain run (runTurn, runClaudeSession, subagent drainOneTurn) pairs each tool_call with its tool_result by toolId and records kanna.tool_call.duration_ms from the entries' own createdAt, with provider, scope (chat or subagent), tool and outcome (ok, error, unfinished). The turn's result entry records every still-pending call as unfinished. The tool label is the closed toolKind union; an MCP call keeps its name only for Kanna's own server (mcp__kanna__tool) and collapses to mcp for any other, so no user server or tool name, id, input or path is ever a label. Its own TOOL_CALL_DURATION_BUCKETS_MS view spans 10ms to 30min. Duration includes any wait for a user approval. See adr-20261209-telemetry-tool-calls-failure-kind | c3-210 | src/server/tool-call-meter.ts, src/server/observability.ts, src/server/otel.adapter.ts |
