import { expect, test } from "vite-plus/test"
import { summarizeTrace, type TraceEvent } from "#e2e/research/gpu-rendering/core/trace.ts"

const MAIN = { pid: 1, tid: 10 }

function span(name: string, startMs: number, cpuMs: number, wallMs = cpuMs, thread = MAIN): TraceEvent {
  return { ph: "X", name, cat: "devtools.timeline", ts: startMs * 1000, dur: wallMs * 1000, tdur: cpuMs * 1000, ...thread, args: {} }
}

function threadName(name: string, thread: { pid: number; tid: number }): TraceEvent {
  return { ph: "M", name: "thread_name", cat: "__metadata", ts: 0, ...thread, args: { name } }
}

function mark(name: string, atMs: number): TraceEvent {
  return { ph: "R", name, cat: "blink.user_timing", ts: atMs * 1000, ...MAIN, args: {} }
}

const THREADS = [
  threadName("CrRendererMain", MAIN),
  threadName("Compositor", { pid: 1, tid: 11 }),
  threadName("CompositorTileWorker1/99", { pid: 1, tid: 12 }),
  threadName("DedicatedWorker thread", { pid: 1, tid: 13 }),
  threadName("CrGpuMain", { pid: 2, tid: 20 }),
]
const WINDOW = [mark("lab:start", 100), mark("lab:end", 200)]

test("nested work is counted once, and layout run from script is reported as forced", () => {
  const summary = summarizeTrace([
    ...THREADS,
    ...WINDOW,
    span("RunTask", 110, 20),
    span("FunctionCall", 111, 12),
    span("Layout", 112, 5),
    span("UpdateLayoutTree", 125, 3),
    span("Layout", 140, 4),
  ])
  expect(summary.main.script).toBeCloseTo(7)
  expect(summary.main.layout).toBeCloseTo(9)
  expect(summary.main.style).toBeCloseTo(3)
  expect(summary.main.other).toBeCloseTo(5)
  expect(summary.mainTotal).toBeCloseTo(24)
  expect(summary.forced).toEqual({ count: 1, ms: 5 })
})

test("a thread that was descheduled is charged its CPU time, not the time it waited", () => {
  const summary = summarizeTrace([...THREADS, ...WINDOW, span("FunctionCall", 110, 4, 60)])
  expect(summary.mainTotal).toBeCloseTo(4)
})

test("work outside the marked window and work on other threads never lands on the main thread", () => {
  const summary = summarizeTrace([
    ...THREADS,
    ...WINDOW,
    span("FunctionCall", 20, 30),
    span("RasterTask", 120, 6, 6, { pid: 1, tid: 12 }),
    span("RunTask", 120, 8, 8, { pid: 2, tid: 20 }),
    span("RunTask", 120, 2, 2, { pid: 1, tid: 11 }),
    span("RunTask", 120, 9, 9, { pid: 1, tid: 13 }),
  ])
  expect(summary.mainTotal).toBe(0)
  expect(summary.threads).toMatchObject({ raster: 6, gpu: 8, compositor: 2, worker: 9 })
})

test("the cost of a frame is all main-thread work up to the next frame", () => {
  const frame = (atMs: number): TraceEvent => ({ ...span("BeginMainThreadFrame", atMs, 0), ph: "I" })
  const summary = summarizeTrace([...THREADS, ...WINDOW, frame(100), span("RunTask", 101, 3), span("RunTask", 106, 4), frame(116), span("RunTask", 117, 1), frame(133)])
  expect(summary.frameCpu).toEqual([7, 1])
})

test("a trace without the marks is refused instead of being summed whole", () => {
  expect(() => summarizeTrace([...THREADS, span("FunctionCall", 1, 1)])).toThrow("lab:start")
})
