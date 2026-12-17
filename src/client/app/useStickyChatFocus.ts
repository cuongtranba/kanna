import { useEffect, type RefObject } from "react"
import {
  hasActiveTextSelection,
  resolveChatFocusAction,
} from "#client/app/chatFocusPolicy.ts"
import type { DomPort } from "#client/ports/domPort.ts"
import type { TimerPort } from "#client/ports/timerPort.ts"
import { domAdapter } from "#client/adapters/dom.adapter.ts"
import { timerAdapter } from "#client/adapters/timer.adapter.ts"

interface StickyChatFocusPorts {
  dom: DomPort
  timer: TimerPort
}

interface StickyChatFocusOptions {
  rootRef: RefObject<HTMLElement | null>
  fallbackRef: RefObject<HTMLTextAreaElement | null>
  enabled: boolean
  canCancel: boolean
  ports?: StickyChatFocusPorts
}

const DEFAULT_PORTS: StickyChatFocusPorts = {
  dom: domAdapter,
  timer: timerAdapter,
}

export function useStickyChatFocus({ rootRef, fallbackRef, enabled, canCancel, ports = DEFAULT_PORTS }: StickyChatFocusOptions) {
  const { dom, timer } = ports

  useEffect(() => {
    if (!enabled) return

    let rafId = 0
    let pointerStartTarget: Element | null = null

    const restoreFocusIfNeeded = (pointerEndTarget: EventTarget | null) => {
      const target = pointerEndTarget instanceof Element ? pointerEndTarget : null
      const root = rootRef.current
      const fallback = fallbackRef.current

      if (resolveChatFocusAction({
        trigger: "pointer",
        activeElement: dom.getActiveElement(),
        pointerStartTarget,
        pointerEndTarget: target,
        root,
        fallback,
        hasActiveOverlay: dom.hasFocusOverlay(),
        hasActiveSelection: hasActiveTextSelection(dom.getSelection()),
      }) !== "restore") {
        pointerStartTarget = null
        return
      }

      fallback?.focus({ preventScroll: true })
      pointerStartTarget = null
    }

    const handlePointerDown = (event: PointerEvent) => {
      timer.cancelAnimationFrame(rafId)
      pointerStartTarget = event.target instanceof Element ? event.target : null
    }

    const handlePointerUp = (event: PointerEvent) => {
      timer.cancelAnimationFrame(rafId)
      rafId = timer.requestAnimationFrame(() => {
        restoreFocusIfNeeded(event.target)
      })
    }

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key !== "Escape") return

      const fallback = fallbackRef.current
      if (resolveChatFocusAction({
        trigger: "escape",
        activeElement: dom.getActiveElement(),
        fallback,
        hasActiveOverlay: dom.hasFocusOverlay(),
        canCancel,
        defaultPrevented: event.defaultPrevented,
      }) !== "escape-focus") {
        return
      }

      event.preventDefault()
      fallback?.focus({ preventScroll: true })
    }

    const cleanupPointerDown = dom.addWindowCaptureListener("pointerdown", handlePointerDown)
    const cleanupPointerUp = dom.addWindowCaptureListener("pointerup", handlePointerUp)
    const cleanupKeyDown = dom.addWindowCaptureListener("keydown", handleKeyDown)

    return () => {
      timer.cancelAnimationFrame(rafId)
      cleanupPointerDown()
      cleanupPointerUp()
      cleanupKeyDown()
    }
  }, [canCancel, dom, enabled, fallbackRef, rootRef, timer])
}
