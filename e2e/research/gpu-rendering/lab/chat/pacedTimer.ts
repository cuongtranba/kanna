import type { TimerPort } from "#client/ports/timerPort.ts"

const VSYNC_SLACK_MS = 2

export function createPacedTimer(base: TimerPort, hz: number): TimerPort {
  const minimumGapMs = 1_000 / hz - VSYNC_SLACK_MS
  const pending = new Map<number, number>()
  let lastRun = Number.NEGATIVE_INFINITY
  let nextId = 0
  return {
    ...base,
    requestAnimationFrame(callback) {
      const id = (nextId += 1)
      const onFrame = (timestamp: number) => {
        if (timestamp !== lastRun && timestamp - lastRun < minimumGapMs) {
          pending.set(id, base.requestAnimationFrame(onFrame))
          return
        }
        pending.delete(id)
        lastRun = timestamp
        callback(timestamp)
      }
      pending.set(id, base.requestAnimationFrame(onFrame))
      return id
    },
    cancelAnimationFrame(id) {
      const handle = pending.get(id)
      if (handle !== undefined) base.cancelAnimationFrame(handle)
      pending.delete(id)
    },
  }
}
