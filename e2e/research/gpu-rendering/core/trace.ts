export interface TraceEvent {
  ph: string
  name: string
  cat: string
  ts: number
  dur?: number
  tdur?: number
  pid: number
  tid: number
  args: { name?: string; frame_reporter?: { state: string; frame_type?: string } }
}

export type MainWork = "script" | "gc" | "style" | "layout" | "paint" | "commit" | "parse" | "other"
export type OtherThread = "compositor" | "pool" | "worker" | "gpu" | "viz"

export interface TraceSummary {
  windowMs: number
  main: Record<MainWork, number>
  mainTotal: number
  mainWaited: number
  forced: { count: number; ms: number }
  threads: Record<OtherThread, number>
  frameIntervals: number[]
  frameCpu: number[]
  compositorFrames: { presented: number; dropped: number }
}

const MAIN_WORK: readonly (readonly [MainWork, RegExp])[] = [
  ["gc", /GC|MinorMC|Scavenge/],
  ["style", /^(UpdateLayoutTree|RecalculateStyles|ScheduleStyleRecalculation)$/],
  ["layout", /^(Layout|LocalFrameView::performLayout|IntersectionObserverController::computeIntersections|HitTest)$/],
  ["paint", /^(PrePaint|Paint|PaintImage|UpdateLayer|UpdateLayerTree|Layerize|CullRectUpdate|LocalFrameView::Run(PrePaint|Paint|CompositingInputs)LifecyclePhase)$/],
  ["commit", /^(Commit|LayerTreeHost::DoUpdateLayers)$/],
  ["parse", /^(ParseHTML|ParseAuthorStyleSheet)$/],
  ["script", /^(FunctionCall|EvaluateScript|RunMicrotasks|BlinkScheduler_PerformMicrotaskCheckpoint|FireAnimationFrame|TimerFire|EventDispatch|HandlePostMessage|V8\.|v8\.)/],
]

const THREAD_NAMES: readonly (readonly [OtherThread, RegExp])[] = [
  ["compositor", /^Compositor$/],
  ["pool", /^(ThreadPoolForegroundWorker|CompositorTileWorker)/],
  ["worker", /^DedicatedWorker/],
  ["gpu", /^CrGpuMain/],
  ["viz", /^VizCompositor/],
]

const FORCEABLE: ReadonlySet<MainWork> = new Set(["style", "layout"])
const FRAME_START = "ProxyMain::BeginMainFrame"
const WINDOW_START = "lab:start"
const WINDOW_END = "lab:end"

interface OpenSpan {
  endUs: number
  work: MainWork
  inScript: boolean
  inForced: boolean
}

function workOf(name: string): MainWork {
  return MAIN_WORK.find(([, pattern]) => pattern.test(name))?.[0] ?? "other"
}

function threadKey(event: TraceEvent): string {
  return `${event.pid}:${event.tid}`
}

function cpuMs(event: TraceEvent): number {
  return (event.tdur ?? 0) / 1_000
}

function spansByThread(events: readonly TraceEvent[], startUs: number, endUs: number): Map<string, TraceEvent[]> {
  const byThread = new Map<string, TraceEvent[]>()
  for (const event of events) {
    if (event.ph !== "X" || event.ts >= endUs) continue
    const spans = byThread.get(threadKey(event)) ?? []
    spans.push(event)
    byThread.set(threadKey(event), spans)
  }
  for (const [key, spans] of byThread) byThread.set(key, wholeTasks(spans, startUs, endUs))
  return byThread
}

function topLevel(spans: readonly TraceEvent[]): TraceEvent[] {
  let endUs = Number.NEGATIVE_INFINITY
  return spans.filter((span) => {
    if (span.ts < endUs) return false
    endUs = span.ts + (span.dur ?? 0)
    return true
  })
}

function wholeTasks(spans: TraceEvent[], startUs: number, endUs: number): TraceEvent[] {
  spans.sort((a, b) => a.ts - b.ts || (b.dur ?? 0) - (a.dur ?? 0))
  const crossing = topLevel(spans)
    .map((task) => ({ from: task.ts, to: task.ts + (task.dur ?? 0) }))
    .filter(({ from, to }) => from < startUs || to > endUs)
  let next = 0
  return spans.filter((span) => {
    while (next < crossing.length && (crossing[next]?.to ?? 0) <= span.ts) next += 1
    return span.ts >= startUs && span.ts < (crossing[next]?.from ?? Number.POSITIVE_INFINITY)
  })
}

function frameTasks(tasks: readonly TraceEvent[], spans: readonly TraceEvent[]): TraceEvent[] {
  const starts = spans.filter((span) => span.name === FRAME_START)
  let next = 0
  return tasks.filter((task) => {
    const before = next
    while (next < starts.length && (starts[next]?.ts ?? 0) < task.ts + (task.dur ?? 0)) next += 1
    return next > before
  })
}

function splitMainWork(spans: readonly TraceEvent[]): Pick<TraceSummary, "main" | "forced"> {
  const main: Record<MainWork, number> = { script: 0, gc: 0, style: 0, layout: 0, paint: 0, commit: 0, parse: 0, other: 0 }
  const forced = { count: 0, ms: 0 }
  const open: OpenSpan[] = []
  for (const span of spans) {
    while (open.length > 0 && (open[open.length - 1]?.endUs ?? 0) <= span.ts) open.pop()
    const parent = open[open.length - 1]
    const work = workOf(span.name)
    const spent = cpuMs(span)
    main[work] += spent
    if (parent) main[parent.work] -= spent
    const isForced = FORCEABLE.has(work) && (parent?.inScript ?? false)
    if (isForced && !parent?.inForced) {
      forced.count += 1
      forced.ms += spent
    }
    open.push({ endUs: span.ts + (span.dur ?? 0), work, inScript: work === "script" || (parent?.inScript ?? false), inForced: isForced || (parent?.inForced ?? false) })
  }
  return { main, forced }
}

function countCompositorFrames(events: readonly TraceEvent[], start: TraceEvent, end: TraceEvent): TraceSummary["compositorFrames"] {
  const states = events
    .filter((event) => event.name === "PipelineReporter" && event.ph === "b" && event.pid === start.pid && event.ts >= start.ts && event.ts < end.ts && event.args.frame_reporter?.frame_type !== "FORKED")
    .map((event) => event.args.frame_reporter?.state ?? "")
  return {
    presented: states.filter((state) => state.startsWith("STATE_PRESENTED")).length,
    dropped: states.filter((state) => state === "STATE_DROPPED").length,
  }
}

export function summarizeTrace(events: readonly TraceEvent[]): TraceSummary {
  const start = events.find((event) => event.name === WINDOW_START)
  const end = events.find((event) => event.name === WINDOW_END)
  if (!start || !end) throw new Error(`the trace has no ${WINDOW_START} and ${WINDOW_END} marks`)

  const byThread = spansByThread(events, start.ts, end.ts)
  const mainKey = threadKey(start)
  const mainSpans = byThread.get(mainKey) ?? []
  const mainTasks = topLevel(mainSpans)
  const threads: Record<OtherThread, number> = { compositor: 0, pool: 0, worker: 0, gpu: 0, viz: 0 }
  for (const event of events) {
    if (event.ph !== "M" || event.name !== "thread_name") continue
    const owner = THREAD_NAMES.find(([, pattern]) => pattern.test(event.args.name ?? ""))?.[0]
    if (!owner || (event.pid !== start.pid && owner !== "gpu" && owner !== "viz")) continue
    threads[owner] += topLevel(byThread.get(threadKey(event)) ?? []).reduce((total, span) => total + cpuMs(span), 0)
  }

  const frameStarts = frameTasks(mainTasks, mainSpans).map((task) => task.ts)
  const frameCpu = frameStarts.slice(1).map(() => 0)
  let frame = 0
  for (const task of mainTasks) {
    while (frame < frameCpu.length && task.ts >= (frameStarts[frame + 1] ?? Number.POSITIVE_INFINITY)) frame += 1
    if (frame < frameCpu.length && task.ts >= (frameStarts[frame] ?? 0)) frameCpu[frame] = (frameCpu[frame] ?? 0) + cpuMs(task)
  }

  return {
    windowMs: (end.ts - start.ts) / 1_000,
    ...splitMainWork(mainSpans),
    mainTotal: mainTasks.reduce((total, task) => total + cpuMs(task), 0),
    mainWaited: mainTasks.reduce((total, task) => total + (task.dur ?? 0) / 1_000 - cpuMs(task), 0),
    threads,
    frameIntervals: frameStarts.slice(1).map((startUs, index) => (startUs - (frameStarts[index] ?? startUs)) / 1_000),
    frameCpu,
    compositorFrames: countCompositorFrames(events, start, end),
  }
}
