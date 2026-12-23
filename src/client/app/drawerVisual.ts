import { animate, spring } from "animejs"
import { useLayoutEffect, useRef } from "react"
import { MOTION_SPRING, prefersReducedMotion } from "#client/lib/motion/index.ts"
import type { DomPort } from "#client/ports/domPort.ts"
import type { TimerPort } from "#client/ports/timerPort.ts"
import { domAdapter } from "#client/adapters/dom.adapter.ts"
import { timerAdapter } from "#client/adapters/timer.adapter.ts"
import { runDetached } from "#client/lib/runDetached.ts"


const PROGRESS_VAR = "--kanna-drawer-progress"
const DRAGGING_CLASS = "kanna-drawer-dragging"

const SETTLE_MAX_MS = 420

export interface DrawerVisual {
  track(progress: number): void
  settle(target: 0 | 1): Promise<void>
  present(target: 0 | 1): Promise<void>
  release(): void
}

export interface DrawerMotion {
  stop(): void
}

export type DrawerAnimator = (
  from: number,
  to: number,
  onUpdate: (progress: number) => void,
  onComplete: () => void,
) => DrawerMotion

const springAnimator: DrawerAnimator = (from, to, onUpdate, onComplete) => {
  const state = { progress: from }
  const animation = animate(state, {
    progress: to,
    ease: spring(MOTION_SPRING.drawer),
    onUpdate: () => { onUpdate(state.progress) },
    onComplete,
  })
  return { stop: () => { animation.cancel() } }
}

interface Settling {
  target: 0 | 1
  done: Promise<void>
  stop(): void
}

export function createDrawerVisual(
  dom: DomPort = domAdapter,
  timer: TimerPort = timerAdapter,
  animator: DrawerAnimator = springAnimator,
): DrawerVisual {
  let current = 0
  let armed = false
  let settledAt: 0 | 1 | null = null
  let settling: Settling | null = null

  const write = (progress: number) => {
    current = progress
    dom.setDocumentElementStyleProperty(PROGRESS_VAR, String(progress))
  }

  const arm = () => {
    if (armed) return
    armed = true
    dom.toggleDocumentElementClass(DRAGGING_CLASS, true)
  }

  const unarm = () => {
    if (!armed) return
    armed = false
    dom.toggleDocumentElementClass(DRAGGING_CLASS, false)
    dom.setDocumentElementStyleProperty(PROGRESS_VAR, "")
  }

  const stopSettling = () => {
    const previous = settling
    settling = null
    previous?.stop()
  }

  const startSettling = (target: 0 | 1): Promise<void> => {
    let resolveDone = () => {}
    const done = new Promise<void>((resolve) => { resolveDone = resolve })
    let ended = false
    let motion: DrawerMotion | null = null
    let timeoutId: number | null = null
    const entry: Settling = { target, done, stop: () => { end(false) } }
    const end = (reached: boolean) => {
      if (ended) return
      ended = true
      if (timeoutId !== null) timer.clearTimeout(timeoutId)
      motion?.stop()
      if (settling === entry) settling = null
      if (reached) {
        write(target)
        unarm()
      }
      resolveDone()
    }
    settling = entry
    motion = animator(current, target, (progress) => { if (!ended) write(progress) }, () => { end(true) })
    if (!ended) timeoutId = timer.setTimeout(() => { end(true) }, SETTLE_MAX_MS)
    return done
  }

  const visual: DrawerVisual = {
    track(progress) {
      stopSettling()
      settledAt = null
      arm()
      write(progress)
    },

    settle(target) {
      if (!armed) return Promise.resolve()
      if (settling?.target === target) return settling.done
      stopSettling()
      settledAt = target
      if (prefersReducedMotion(dom) || current === target) {
        write(target)
        unarm()
        return Promise.resolve()
      }
      return startSettling(target)
    },

    present(target) {
      if (settling?.target === target) return settling.done
      if (!armed && settledAt === target) return Promise.resolve()
      if (!armed) {
        arm()
        write(target === 1 ? 0 : 1)
      }
      return visual.settle(target)
    },

    release() {
      stopSettling()
      unarm()
    },
  }
  return visual
}

export function usePresentDrawerOnToggle(open: boolean, enabled: boolean, visual: DrawerVisual): void {
  const previous = useRef(open)
  useLayoutEffect(() => {
    if (previous.current === open) return
    previous.current = open
    if (!enabled) return
    runDetached("sidebar drawer present", visual.present(open ? 1 : 0))
  }, [open, enabled, visual])
}
