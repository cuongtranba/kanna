export interface Recording {
  durationMs: number
  frameIntervals: number[]
  longFrames: { durationMs: number; blockingMs: number; forcedLayoutMs: number }[]
  commits: number
  inputDelays: number[]
  inputToPaint: number[]
}

export interface Recorder {
  begin(): void
  end(): Recording
}

interface LongFrameEntry extends PerformanceEntry {
  blockingDuration: number
  scripts: { forcedStyleAndLayoutDuration: number }[]
}

interface InputEntry extends PerformanceEntry {
  processingEnd: number
}

function countCommits(): () => number {
  let commits = 0
  Object.assign(window, {
    __REACT_DEVTOOLS_GLOBAL_HOOK__: {
      supportsFiber: true,
      renderers: new Map(),
      inject: () => 1,
      checkDCE: () => undefined,
      onScheduleFiberRoot: () => undefined,
      onCommitFiberUnmount: () => undefined,
      onPostCommitFiberRoot: () => undefined,
      onCommitFiberRoot: () => { commits += 1 },
    },
  })
  return () => commits
}

function isLongFrame(entry: PerformanceEntry): entry is LongFrameEntry {
  return entry.entryType === "long-animation-frame"
}

function isInput(entry: PerformanceEntry): entry is InputEntry {
  return entry.entryType === "event" || entry.entryType === "first-input"
}

function observe(type: string, onEntry: (entry: PerformanceEntry) => void): void {
  if (!PerformanceObserver.supportedEntryTypes.includes(type)) return
  new PerformanceObserver((list) => list.getEntries().forEach(onEntry)).observe({ type, buffered: false, durationThreshold: 16 } as PerformanceObserverInit)
}

export function createRecorder(): Recorder {
  const commits = countCommits()
  let current: Recording | null = null
  let startedAt = 0
  let commitsAtStart = 0
  let lastFrame: number | null = null

  observe("long-animation-frame", (entry) => {
    if (!current || !isLongFrame(entry) || entry.startTime < startedAt) return
    const forcedLayoutMs = entry.scripts.reduce((total, script) => total + script.forcedStyleAndLayoutDuration, 0)
    current.longFrames.push({ durationMs: entry.duration, blockingMs: entry.blockingDuration, forcedLayoutMs })
  })
  observe("event", (entry) => {
    if (current && isInput(entry) && entry.startTime >= startedAt) current.inputDelays.push(entry.duration)
  })

  window.addEventListener("keydown", ({ timeStamp }) => {
    const recording = current
    if (!recording) return
    requestAnimationFrame(() => {
      const { port1, port2 } = new MessageChannel()
      port1.onmessage = () => { recording.inputToPaint.push(performance.now() - timeStamp) }
      port2.postMessage(null)
    })
  }, { capture: true })

  const onFrame = (timestamp: number) => {
    if (!current) return
    if (lastFrame !== null) current.frameIntervals.push(timestamp - lastFrame)
    lastFrame = timestamp
    requestAnimationFrame(onFrame)
  }

  return {
    begin() {
      startedAt = performance.now()
      commitsAtStart = commits()
      lastFrame = null
      current = { durationMs: 0, frameIntervals: [], longFrames: [], commits: 0, inputDelays: [], inputToPaint: [] }
      performance.mark("lab:start")
      requestAnimationFrame(onFrame)
    },
    end() {
      if (!current) throw new Error("end() was called before begin()")
      performance.mark("lab:end")
      const recording = { ...current, durationMs: performance.now() - startedAt, commits: commits() - commitsAtStart }
      current = null
      return recording
    },
  }
}
