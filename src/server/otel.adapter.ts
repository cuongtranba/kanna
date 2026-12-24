
import fs from "node:fs"
import os from "node:os"
import path from "node:path"
import { metrics, trace } from "@opentelemetry/api"
import { NodeTracerProvider, BatchSpanProcessor } from "@opentelemetry/sdk-trace-node"
import { AggregationType, MeterProvider, PeriodicExportingMetricReader, type ViewOptions } from "@opentelemetry/sdk-metrics"
import { OTLPTraceExporter } from "@opentelemetry/exporter-trace-otlp-http"
import { OTLPMetricExporter } from "@opentelemetry/exporter-metrics-otlp-http"
import { resourceFromAttributes } from "@opentelemetry/resources"
import { log } from "#shared/log.ts"
import {
  resetMetricInstrumentCache,
  CHILD_PROCESS_COUNT,
  CHILD_PROCESS_RSS_BYTES,
  COMPACTION_POST_TOKENS,
  COMPACTION_PRE_TOKENS,
  COMPACTION_TOKEN_BUCKETS,
  DURATION_BUCKETS_MS,
  EVENT_LOOP_DELAY_MAX_MS,
  EVENT_LOOP_DELAY_P50_MS,
  EVENT_LOOP_DELAY_P99_MS,
  HOST_MEMORY_TOTAL_BYTES,
  PACKAGE_APPLY_DURATION_MS,
  LEFTOVER_PROCESS_MEMORY_BYTES,
  PROCESS_MEMORY_CEILING_BYTES,
  PROCESS_RSS_BYTES,
  PROCESS_RSS_RATIO,
  SUBAGENT_RUN_DURATION_MS,
  TOOL_CALL_DURATION_BUCKETS_MS,
  TOOL_CALL_DURATION_MS,
  TURN_DURATION_MS,
  METER_SCOPE,
  PROCESS_EXTERNAL_BYTES,
  PROCESS_HEAP_TOTAL_BYTES,
  PROCESS_HEAP_USED_BYTES,
} from "#server/observability.ts"
import { resolveMemoryCeiling, resolveRssRatio } from "#server/memory-ceiling.ts"
import { startProcessVitalsSampler, type ProcessVitalsSampler } from "#server/process-vitals-sampler.adapter.ts"
import { leftoverMemoryBytes, type ProcessVitals } from "#server/process-vitals.ts"
import { readIntEnv } from "#server/env-int.ts"
import { resolveOtelConfig, type ResolvedOtelConfig, type TelemetrySettingsInput } from "#server/otel-config.ts"

const HISTOGRAM_BUCKETS: readonly {
  instrumentNames: readonly string[]
  boundaries: readonly number[]
}[] = [
  { instrumentNames: [TURN_DURATION_MS, SUBAGENT_RUN_DURATION_MS, PACKAGE_APPLY_DURATION_MS], boundaries: DURATION_BUCKETS_MS },
  { instrumentNames: [TOOL_CALL_DURATION_MS], boundaries: TOOL_CALL_DURATION_BUCKETS_MS },
  { instrumentNames: [COMPACTION_PRE_TOKENS, COMPACTION_POST_TOKENS], boundaries: COMPACTION_TOKEN_BUCKETS },
]

export function histogramViews(): ViewOptions[] {
  return HISTOGRAM_BUCKETS.flatMap(({ instrumentNames, boundaries }) =>
    instrumentNames.map((instrumentName) => ({
      instrumentName,
      aggregation: {
        type: AggregationType.EXPLICIT_BUCKET_HISTOGRAM,
        options: { boundaries: [...boundaries] },
      },
    })),
  )
}

export interface ObservabilityHandle {
  shutdown(): Promise<void>
  applyTelemetrySettings(telemetry: TelemetrySettingsInput): void
}

export interface InitObservabilityArgs {
  dataDir: string
  telemetry?: TelemetrySettingsInput
  machineName?: string
  onVitals?: (vitals: ProcessVitals) => void
}

const DEFAULT_METRIC_INTERVAL_MS = 15_000

function metricIntervalMs(): number {
  return readIntEnv(process.env.KANNA_OTEL_METRIC_INTERVAL_MS, DEFAULT_METRIC_INTERVAL_MS)
}

function formatVitals({ eventLoop, children, leftovers }: ProcessVitals, mb: (n: number) => number): string {
  const loopPart = eventLoop
    ? ` loopP99=${Math.round(eventLoop.p99Ms)}ms loopMax=${Math.round(eventLoop.maxMs)}ms`
    : ""
  if (!children) return loopPart
  const totalMb = mb(children.reduce((sum, usage) => sum + usage.rssBytes, 0))
  const breakdown = children.map((usage) => `${usage.kind}=${mb(usage.rssBytes)}MB×${usage.count}`).join(" ")
  const breakdownPart = breakdown ? ` (${breakdown})` : ""
  const leftoverPart = leftovers?.length ? ` leftovers=${mb(leftoverMemoryBytes(leftovers))}MB×${leftovers.length}` : ""
  return `${loopPart} children=${totalMb}MB${breakdownPart}${leftoverPart}`
}

function startOtel(config: ResolvedOtelConfig, vitals: ProcessVitalsSampler): () => Promise<void> {
  const resource = resourceFromAttributes({
    "service.name": config.serviceName,
    "service.version": config.serviceVersion,
    "host.name": config.machineName,
  })
  const tracerProvider = new NodeTracerProvider({
    resource,
    spanProcessors: [
      new BatchSpanProcessor(new OTLPTraceExporter(config.traceUrl ? { url: config.traceUrl } : {})),
    ],
  })
  tracerProvider.register()
  const meterProvider = new MeterProvider({
    resource,
    views: histogramViews(),
    readers: [
      new PeriodicExportingMetricReader({
        exporter: new OTLPMetricExporter(config.metricUrl ? { url: config.metricUrl } : {}),
        exportIntervalMillis: metricIntervalMs(),
      }),
    ],
  })
  metrics.setGlobalMeterProvider(meterProvider)
  resetMetricInstrumentCache()
  registerMemoryGauges(vitals)
  log.info("[kanna/otel] tracing + metrics enabled", {
    serviceName: config.serviceName,
    endpoint: config.traceUrl
      ?? process.env.OTEL_EXPORTER_OTLP_ENDPOINT
      ?? "http://localhost:4318 (default)",
  })
  return async () => {
    await tracerProvider.shutdown()
    await meterProvider.shutdown()
    trace.disable()
    metrics.disable()
    resetMetricInstrumentCache()
  }
}

export function initObservability(args: InitObservabilityArgs): ObservabilityHandle {
  const teardowns: Array<() => Promise<void> | void> = []
  let otelTeardown: (() => Promise<void>) | null = null
  let otelConfig: ResolvedOtelConfig | null = null
  let transition: Promise<void> = Promise.resolve()

  const vitals = startProcessVitalsSampler({ intervalMs: metricIntervalMs(), onSample: args.onVitals })
  teardowns.push(() => vitals.stop())

  const startFromConfig = (config: ResolvedOtelConfig | null) => {
    otelConfig = config
    if (!config) return
    try {
      otelTeardown = startOtel(config, vitals)
    } catch (err) {
      otelTeardown = null
      log.warn("[kanna/otel] init failed; continuing without export", { err })
    }
  }

  const readOtelEnv = () => ({
    KANNA_OTEL: process.env.KANNA_OTEL,
    KANNA_OTEL_SERVICE_NAME: process.env.KANNA_OTEL_SERVICE_NAME,
    OTEL_EXPORTER_OTLP_ENDPOINT: process.env.OTEL_EXPORTER_OTLP_ENDPOINT,
  })

  startFromConfig(resolveOtelConfig({
    env: readOtelEnv(),
    telemetry: args.telemetry,
    machineName: args.machineName ?? "",
  }))

  const memlogMs = readIntEnv(process.env.KANNA_MEMLOG_MS, 60_000, { min: 0 })
  if (memlogMs > 0) {
    const timer = setInterval(() => {
      const usage = process.memoryUsage()
      const mb = (n: number) => Math.round(n / 1048576)
      log.info(`[kanna/mem] rss=${mb(usage.rss)}MB heapUsed=${mb(usage.heapUsed)}MB`
        + ` heapTotal=${mb(usage.heapTotal)}MB external=${mb(usage.external)}MB`
        + `${formatVitals(vitals.latest(), mb)}`)
    }, memlogMs)
    timer.unref?.()
    teardowns.push(() => clearInterval(timer))
  }

  if (process.env.KANNA_HEAP_SNAPSHOT !== "disabled") {
    const onSigusr2 = () => {
      try {
        const dir = path.join(args.dataDir, "heap-snapshots")
        fs.mkdirSync(dir, { recursive: true })
        const stamp = new Date().toISOString().replace(/[:.]/g, "-")
        const file = path.join(dir, `kanna-${stamp}.heapsnapshot`)
        fs.writeFileSync(file, Bun.generateHeapSnapshot("v8"))
        log.info("[kanna/mem] heap snapshot written", { file })
      } catch (err) {
        log.warn("[kanna/mem] heap snapshot failed", { err })
      }
    }
    process.on("SIGUSR2", onSigusr2)
    teardowns.push(() => { process.off("SIGUSR2", onSigusr2) })
  }

  return {
    async shutdown() {
      await transition.catch(() => undefined)
      const otel = otelTeardown
      otelTeardown = null
      if (otel) {
        try {
          await otel()
        } catch (err) {
          log.warn("[kanna/otel] teardown failed", { err })
        }
      }
      for (const teardown of teardowns.splice(0)) {
        try {
          await teardown()
        } catch (err) {
          log.warn("[kanna/otel] teardown failed", { err })
        }
      }
      trace.disable()
      metrics.disable()
    },

    applyTelemetrySettings(telemetry) {
      const next = resolveOtelConfig({
        env: readOtelEnv(),
        telemetry,
        machineName: args.machineName ?? "",
      })
      if (JSON.stringify(next) === JSON.stringify(otelConfig)) return
      otelConfig = next
      transition = transition.then(async () => {
        const previous = otelTeardown
        otelTeardown = null
        if (previous) {
          try {
            await previous()
          } catch (err) {
            log.warn("[kanna/otel] teardown failed", { err })
          }
        }
        startFromConfig(next)
        if (!next) log.info("[kanna/otel] tracing + metrics disabled via settings")
      })
    },
  }
}

function isRunningUnderPm2(): boolean {
  return process.env.pm_id !== undefined
}

function registerMemoryGauges(vitals: ProcessVitalsSampler): void {
  const meter = metrics.getMeter(METER_SCOPE)
  const rss = meter.createObservableGauge(PROCESS_RSS_BYTES)
  const heapUsed = meter.createObservableGauge(PROCESS_HEAP_USED_BYTES)
  const heapTotal = meter.createObservableGauge(PROCESS_HEAP_TOTAL_BYTES)
  const external = meter.createObservableGauge(PROCESS_EXTERNAL_BYTES)
  const hostMemoryTotal = meter.createObservableGauge(HOST_MEMORY_TOTAL_BYTES)
  const memoryCeiling = meter.createObservableGauge(PROCESS_MEMORY_CEILING_BYTES)
  const rssRatio = meter.createObservableGauge(PROCESS_RSS_RATIO)
  const loopP50 = meter.createObservableGauge(EVENT_LOOP_DELAY_P50_MS)
  const loopP99 = meter.createObservableGauge(EVENT_LOOP_DELAY_P99_MS)
  const loopMax = meter.createObservableGauge(EVENT_LOOP_DELAY_MAX_MS)
  const childRss = meter.createObservableGauge(CHILD_PROCESS_RSS_BYTES)
  const childCount = meter.createObservableGauge(CHILD_PROCESS_COUNT)
  const leftoverMemory = meter.createObservableGauge(LEFTOVER_PROCESS_MEMORY_BYTES)
  meter.addBatchObservableCallback(
    (result) => {
      const usage = process.memoryUsage()
      const totalBytes = os.totalmem()
      const ceilingBytes = resolveMemoryCeiling({ totalBytes, underPm2: isRunningUnderPm2() })
      result.observe(rss, usage.rss)
      result.observe(heapUsed, usage.heapUsed)
      result.observe(heapTotal, usage.heapTotal)
      result.observe(external, usage.external)
      result.observe(hostMemoryTotal, totalBytes)
      result.observe(memoryCeiling, ceilingBytes)
      result.observe(rssRatio, resolveRssRatio(usage.rss, ceilingBytes))
      const { eventLoop, children, leftovers } = vitals.latest()
      if (eventLoop) {
        result.observe(loopP50, eventLoop.p50Ms)
        result.observe(loopP99, eventLoop.p99Ms)
        result.observe(loopMax, eventLoop.maxMs)
      }
      for (const usage of children ?? []) {
        result.observe(childRss, usage.rssBytes, { kind: usage.kind })
        result.observe(childCount, usage.count, { kind: usage.kind })
      }
      if (leftovers) result.observe(leftoverMemory, leftoverMemoryBytes(leftovers))
    },
    [rss, heapUsed, heapTotal, external, hostMemoryTotal, memoryCeiling, rssRatio, loopP50, loopP99, loopMax, childRss, childCount, leftoverMemory],
  )
}
