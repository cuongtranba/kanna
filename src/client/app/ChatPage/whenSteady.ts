import type { TimerPort } from "../../ports/timerPort"

const STEADY_FRAMES = 2
const MAX_PLACING_FRAMES = 120

export function whenSteady(timer: TimerPort, read: () => string | null, done: () => void): () => void {
  let last: string | null = null
  let steady = 0
  let frames = 0
  const check = () => {
    const now = read()
    steady = now !== null && now === last ? steady + 1 : 0
    last = now
    frames += 1
    if (steady === STEADY_FRAMES || frames === MAX_PLACING_FRAMES) done()
    else frame = timer.requestAnimationFrame(check)
  }
  let frame = timer.requestAnimationFrame(check)
  return () => timer.cancelAnimationFrame(frame)
}
