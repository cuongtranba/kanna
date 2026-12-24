
import {
  metrics,
  trace,
  SpanStatusCode,
  type Attributes,
  type Counter,
  type Histogram,
  type Span,
  type UpDownCounter,
} from "@opentelemetry/api"

export const PROCESS_RSS_BYTES = "kanna.process.rss_bytes"

export const PROCESS_HEAP_USED_BYTES = "kanna.process.heap_used_bytes"

export const PROCESS_HEAP_TOTAL_BYTES = "kanna.process.heap_total_bytes"

export const PROCESS_EXTERNAL_BYTES = "kanna.process.external_bytes"

export const AUTOCONTINUE_FIRED = "kanna.autocontinue.fired"

export const QUEUED_MESSAGE_RECOVERED = "kanna.queued_message.recovered"

export const LOOP_WAKE_RECOVERED = "kanna.loop.wake.recovered"

export const MCP_SOURCE_ITEMS = "kanna.mcp_source.items"

export const MCP_SOURCE_ERRORS = "kanna.mcp_source.errors"

export const EVENT_LOOP_DELAY_P50_MS = "kanna.event_loop.delay_p50_ms"

export const EVENT_LOOP_DELAY_P99_MS = "kanna.event_loop.delay_p99_ms"

export const EVENT_LOOP_DELAY_MAX_MS = "kanna.event_loop.delay_max_ms"

export const CHILD_PROCESS_RSS_BYTES = "kanna.process.children.rss_bytes"

export const CHILD_PROCESS_COUNT = "kanna.process.children.count"

export const LEFTOVER_PROCESS_MEMORY_BYTES = "kanna.process.leftovers.memory_bytes"

export const HOST_MEMORY_TOTAL_BYTES = "kanna.host.memory_total_bytes"

export const PROCESS_MEMORY_CEILING_BYTES = "kanna.process.memory_ceiling_bytes"

export const PROCESS_RSS_RATIO = "kanna.process.rss_ratio"

export const SUBAGENT_RUN_FINISHED = "kanna.subagent.run.finished"
export const HARNESS_PROBLEMS = "kanna.harness.problems"
export const HARNESS_PROBLEM_RETRIES = "kanna.harness.problem_retries"

export const TURN_DURATION_MS = "kanna.turn.duration_ms"

export const SUBAGENT_RUN_DURATION_MS = "kanna.subagent.run.duration_ms"

export const TOOL_CALL_DURATION_MS = "kanna.tool_call.duration_ms"

export const TURN_TOKENS = "kanna.turn.tokens"

export const TURN_COST_USD = "kanna.turn.cost_usd"

export const SUBAGENT_TOKENS = "kanna.subagent.tokens"

export const PACKAGE_CHECK_FINISHED = "kanna.packages.check_finished"

export const PACKAGE_APPLY_FINISHED = "kanna.packages.apply_finished"

export const PACKAGE_UPDATE_RATE_LIMITED = "kanna.packages.update_rate_limited"

export const PACKAGE_CHECK_DURATION_MS = "kanna.packages.check_duration_ms"

export const PACKAGE_APPLY_DURATION_MS = "kanna.packages.apply_duration_ms"

export const COMPACTION_STARTED = "kanna.compaction.started"

export const COMPACTION_FINISHED = "kanna.compaction.finished"

export const COMPACTION_PRE_TOKENS = "kanna.compaction.pre_tokens"

export const COMPACTION_POST_TOKENS = "kanna.compaction.post_tokens"

export const REMOTE_MCP_TOOL_CALL = "kanna.remote_mcp.tool_call"

export const BUS_PUBLISHED_TOTAL = "kanna.bus.published"

export const BUS_HANDLER_ERRORS_TOTAL = "kanna.bus.handler_errors"

export const BUS_MIRROR_DROPPED_TOTAL = "kanna.bus.mirror_dropped"

export const NATS_SERVER_RESTARTS_TOTAL = "kanna.nats_server.restarts"

export const GENUI_SPEC_CHECKED = "kanna.genui.spec.checked"

export const GENUI_DATASET_QUERY = "kanna.genui.dataset.query"

export const GENUI_DATASET_QUERY_DURATION_MS = "kanna.genui.dataset.query_duration_ms"

export const GENUI_TOOL_APPROVED = "kanna.genui.dataset.tool_approved"

export const DURATION_BUCKETS_MS: readonly number[] = [
  1_000, 2_000, 5_000, 10_000, 20_000, 30_000,
  60_000, 120_000, 300_000, 600_000, 1_200_000, 1_800_000,
]

export const TOOL_CALL_DURATION_BUCKETS_MS: readonly number[] = [
  10, 50, 100, 250, 500, 1_000, 2_500, 5_000, 10_000, 30_000,
  60_000, 120_000, 300_000, 600_000, 1_800_000,
]

export const COMPACTION_TOKEN_BUCKETS: readonly number[] = [
  1_000, 5_000, 10_000, 25_000, 50_000, 100_000,
  150_000, 200_000, 300_000, 500_000, 800_000, 1_200_000,
]

export const METER_SCOPE = "kanna"

export async function withSpan<T>(
  name: string,
  attributes: Attributes,
  fn: (span: Span) => Promise<T>,
): Promise<T> {
  return trace.getTracer(METER_SCOPE).startActiveSpan(name, { attributes }, async (span) => {
    try {
      const result = await fn(span)
      span.setStatus({ code: SpanStatusCode.OK })
      return result
    } catch (error) {
      span.recordException(error instanceof Error ? error : new Error(String(error)))
      span.setStatus({ code: SpanStatusCode.ERROR, message: String(error) })
      throw error
    } finally {
      span.end()
    }
  })
}

const counters = new Map<string, Counter>()
const upDowns = new Map<string, UpDownCounter>()
const histograms = new Map<string, Histogram>()

export function resetMetricInstrumentCache(): void {
  counters.clear()
  upDowns.clear()
  histograms.clear()
}

export function addCounter(name: string, value: number, attributes?: Attributes): void {
  let counter = counters.get(name)
  if (!counter) {
    counter = metrics.getMeter(METER_SCOPE).createCounter(name)
    counters.set(name, counter)
  }
  counter.add(value, attributes)
}

export function recordUpDown(name: string, value: number, attributes?: Attributes): void {
  let instrument = upDowns.get(name)
  if (!instrument) {
    instrument = metrics.getMeter(METER_SCOPE).createUpDownCounter(name)
    upDowns.set(name, instrument)
  }
  instrument.add(value, attributes)
}

export function recordHistogram(name: string, value: number, attributes?: Attributes): void {
  let instrument = histograms.get(name)
  if (!instrument) {
    instrument = metrics.getMeter(METER_SCOPE).createHistogram(name)
    histograms.set(name, instrument)
  }
  instrument.record(value, attributes)
}
