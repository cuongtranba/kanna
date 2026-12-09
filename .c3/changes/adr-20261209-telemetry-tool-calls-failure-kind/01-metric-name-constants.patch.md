---
target: c3-234
scope: block
base: c3-234#n14680@v1:sha256:baf73e500d70c7839d1a068ebd73eca6f7abde1ed5b435d6a2dc744a381f335f
---
| Metric name constants | OUT | PROCESS_RSS_BYTES, EVENT_LOOP_DELAY_P50_MS, EVENT_LOOP_DELAY_P99_MS, EVENT_LOOP_DELAY_MAX_MS, CHILD_PROCESS_RSS_BYTES, CHILD_PROCESS_COUNT, SUBAGENT_RUN_FINISHED, TURN_DURATION_MS, SUBAGENT_RUN_DURATION_MS, TURN_TOKENS, TURN_COST_USD, SUBAGENT_TOKENS, TOOL_CALL_DURATION_MS are the single source for both the emitting call site and the alert query that reads it back. A new instrument must also be added to EXPORTED_PROM_METRICS in its Prometheus form (_total for a counter, the _bucket/_count/_sum expansion for a histogram) before any rule may name it | c3-2 | src/server/observability.ts, src/ops/alerting/rules.ts |
