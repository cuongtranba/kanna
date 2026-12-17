
import { engine } from "animejs"
import type { DomPort } from "#client/ports/domPort.ts"
import { domAdapter } from "#client/adapters/dom.adapter.ts"

export * from "#client/lib/motion/tokens.ts"

export const REDUCED_MOTION_QUERY = "(prefers-reduced-motion: reduce)"

export function prefersReducedMotion(dom: DomPort = domAdapter): boolean {
  return dom.matchesMediaQuery(REDUCED_MOTION_QUERY)
}

export function configureMotionEngine(): void {
  engine.pauseOnDocumentHidden = false
  engine.resume()
}
