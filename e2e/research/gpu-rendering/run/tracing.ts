import { loadavg } from "node:os"
import { gzipSync } from "node:zlib"
import type { Browser, Page } from "@playwright/test"
import { summarizeTrace, type TraceEvent, type TraceSummary } from "#e2e/research/gpu-rendering/core/trace.ts"

const CATEGORIES = ["toplevel", "devtools.timeline", "disabled-by-default-devtools.timeline", "blink.user_timing", "v8", "cc", "gpu", "viz", "benchmark", "__metadata"]
const KEPT_NAMES: ReadonlySet<string> = new Set(["thread_name", "lab:start", "lab:end", "PipelineReporter"])
const KEPT_KEYS = ["ph", "name", "cat", "ts", "dur", "tdur", "pid", "tid"] as const
const TIMELINE = /timeline|toplevel|user_timing|__metadata|benchmark/

export interface Traced {
  summary: TraceSummary
  loadAverage: number
}

function slim(events: readonly TraceEvent[]): object[] {
  return events
    .filter((event) => KEPT_NAMES.has(event.name) || (event.ph === "X" && TIMELINE.test(event.cat)))
    .map((event) => ({
      ...Object.fromEntries(KEPT_KEYS.flatMap((key) => (event[key] === undefined ? [] : [[key, event[key]]]))),
      args: KEPT_NAMES.has(event.name) ? { name: event.args.name, frame_reporter: event.args.frame_reporter } : {},
    }))
}

export async function traceWhile(browser: Browser, act: () => Promise<void>, keepAt?: string): Promise<Traced> {
  const session = await browser.newBrowserCDPSession()
  const events: TraceEvent[] = []
  session.on("Tracing.dataCollected", ({ value }) => {
    for (const event of value as object[] as TraceEvent[]) events.push(event)
  })
  await session.send("Tracing.start", { transferMode: "ReportEvents", traceConfig: { includedCategories: CATEGORIES, recordMode: "recordAsMuchAsPossible", traceBufferSizeInKb: 1_000_000 } })
  const loadAverage = loadavg()[0] ?? 0
  await act()
  const complete = new Promise((resolve) => session.once("Tracing.tracingComplete", resolve))
  await session.send("Tracing.end")
  await complete
  await session.detach()
  if (keepAt) await Bun.write(keepAt, gzipSync(JSON.stringify({ traceEvents: slim(events) }), { level: 9 }))
  return { summary: summarizeTrace(events), loadAverage }
}

export async function usedHeapMb(page: Page): Promise<number> {
  const session = await page.context().newCDPSession(page)
  await session.send("HeapProfiler.collectGarbage")
  const { usedSize } = await session.send("Runtime.getHeapUsage")
  await session.detach()
  return usedSize / 1_048_576
}
