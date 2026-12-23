import {
  DndContext,
  PointerSensor,
  pointerWithin,
  useSensor,
  useSensors,
  type CollisionDetection,
  type DragEndEvent,
  type DragMoveEvent,
  type DragStartEvent,
} from "@dnd-kit/core"
import { type ReactNode, useCallback } from "react"
import type { SplitPosition } from "#client/lib/paneTree/index.ts"
import { usePaneDragStore } from "#client/stores/paneDragStore.ts"
import { parsePaneDndId } from "#client/components/panes/paneDndIds.ts"
import { resolvePaneDropIntent } from "#client/components/panes/paneDropGeometry.ts"


export interface PaneDndProviderProps {
  children: ReactNode
  onMoveTab: (tabId: string, toPaneId: string) => void
  onSplitWithTab: (tabId: string, paneId: string, position: SplitPosition) => void
  onPlaceTab: (tabId: string, targetTabId: string) => void
}

const DROP_PRIORITY = { tab: 0, strip: 1, pane: 2 } as const

const POINTER_ACTIVATION = { activationConstraint: { distance: 4 } }

const ACCESSIBILITY = {
  screenReaderInstructions: {
    draggable: "To move a tab within its strip, press Alt+Shift+Left Arrow or Alt+Shift+Right Arrow. Drag it with a pointer to reorder, split or move it to another pane.",
  },
}

const tabsBeforePanes: CollisionDetection = (args) => {
  const hits = pointerWithin(args)
  const best = Math.min(...hits.map((hit) => DROP_PRIORITY[parsePaneDndId(hit.id).kind]))
  return hits.filter((hit) => DROP_PRIORITY[parsePaneDndId(hit.id).kind] === best)
}

function pointerFromDrag(activatorEvent: Event, delta: { x: number; y: number }) {
  if (!(activatorEvent instanceof MouseEvent)) return null
  return { x: activatorEvent.clientX + delta.x, y: activatorEvent.clientY + delta.y }
}

export function PaneDndProvider({ children, onMoveTab, onSplitWithTab, onPlaceTab }: PaneDndProviderProps) {
  const sensors = useSensors(useSensor(PointerSensor, POINTER_ACTIVATION))

  const beginDrag = usePaneDragStore((state) => state.beginDrag)
  const hoverPane = usePaneDragStore((state) => state.hoverPane)
  const clearHover = usePaneDragStore((state) => state.clearHover)
  const endDrag = usePaneDragStore((state) => state.endDrag)

  const handleDragStart = useCallback(
    (event: DragStartEvent) => {
      const active = parsePaneDndId(event.active.id)
      if (active.kind === "tab") beginDrag(active.tabId)
    },
    [beginDrag],
  )

  const handleDragMove = useCallback(
    (event: DragMoveEvent) => {
      const over = event.over
      const target = over ? parsePaneDndId(over.id) : null
      if (!over || target?.kind !== "pane") {
        clearHover()
        return
      }

      const pointer = pointerFromDrag(event.activatorEvent, event.delta)
      if (!pointer) {
        clearHover()
        return
      }

      hoverPane(String(over.id), resolvePaneDropIntent({ pointer, rect: over.rect }))
    },
    [clearHover, hoverPane],
  )

  const handleDragEnd = useCallback(
    (event: DragEndEvent) => {
      const { intent, overPaneId } = usePaneDragStore.getState()
      const active = parsePaneDndId(event.active.id)
      const target = event.over ? parsePaneDndId(event.over.id) : null
      endDrag()

      if (active.kind !== "tab" || !target) return
      const tabId = active.tabId
      if (target.kind === "tab") {
        if (target.tabId !== tabId) onPlaceTab(tabId, target.tabId)
        return
      }
      if (target.kind === "strip") {
        onMoveTab(tabId, target.paneId)
        return
      }
      if (!overPaneId || !intent) return

      if (intent.kind === "merge") {
        onMoveTab(tabId, overPaneId)
        return
      }

      onSplitWithTab(tabId, overPaneId, intent.position)
    },
    [endDrag, onMoveTab, onPlaceTab, onSplitWithTab],
  )

  return (
    <DndContext
      sensors={sensors}
      collisionDetection={tabsBeforePanes}
      accessibility={ACCESSIBILITY}
      onDragStart={handleDragStart}
      onDragMove={handleDragMove}
      onDragEnd={handleDragEnd}
      onDragCancel={endDrag}
    >
      {children}
    </DndContext>
  )
}
