---
target: c3-234
scope: block
base: c3-234#n15285@v1:sha256:e4c9860c4a378ba5f8a2c4df5ee46d98bf42692f576c163846d12cd3878a05f8
---
| Metric name constants | OUT | PROCESS_RSS_BYTES, EVENT_LOOP_DELAY_P50_MS, EVENT_LOOP_DELAY_P99_MS, EVENT_LOOP_DELAY_MAX_MS, CHILD_PROCESS_RSS_BYTES, CHILD_PROCESS_COUNT, LEFTOVER_PROCESS_MEMORY_BYTES, SUBAGENT_RUN_FINISHED, TURN_DURATION_MS, SUBAGENT_RUN_DURATION_MS, TURN_TOKENS, TURN_COST_USD, SUBAGENT_TOKENS, TOOL_CALL_DURATION_MS are the single source for both the emitting call site and the alert query that reads it back. A new instrument must also be added to EXPORTED_PROM_METRICS in its Prometheus form (_total for a counter, the _bucket/_count/_sum expansion for a histogram) before any rule may name it | c3-2 | src/server/observability.ts, src/ops/alerting/rules.ts |
