import { useEffect } from "react"
import { create } from "zustand"
import { domAdapter } from "#client/adapters/dom.adapter.ts"
import type { DomPort } from "#client/ports/domPort.ts"
import { isRoomyViewport } from "#client/lib/viewport.ts"

interface ViewportState {
  width: number
  height: number
  syncViewport: (width: number, height: number) => void
}

export const useViewportStore = create<ViewportState>()((set) => ({
  width: 0,
  height: 0,
  syncViewport: (width, height) =>
    set((state) => {
      if (!Number.isFinite(width) || !Number.isFinite(height)) return state
      if (state.width === width && state.height === height) return state
      return { width, height }
    }),
}))

export function selectRoomyViewport(state: Pick<ViewportState, "width">): boolean {
  return isRoomyViewport(state.width)
}

export function useViewportSubscription(ports: { dom: DomPort } = { dom: domAdapter }) {
  const dom = ports.dom
  const syncViewport = useViewportStore((state) => state.syncViewport)

  useEffect(() => {
    const measure = () => syncViewport(dom.getInnerWidth(), dom.getInnerHeight())
    measure()
    return dom.addWindowListener("resize", measure)
  }, [dom, syncViewport])
}
