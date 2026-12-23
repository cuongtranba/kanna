import { useDroppable } from "@dnd-kit/core"
import { Fragment, type ReactNode, useCallback, useEffect, useLayoutEffect, useMemo, useRef } from "react"
import { useGroupRef, type Layout } from "react-resizable-panels"
import {
  axisOf,
  fitPaneTree,
  foldPanes,
  isGroup,
  requiredExtent,
  toSourceSizes,
  type FittedPaneTree,
  type PaneGroup,
  type PaneLayout,
  type PaneLeaf,
  type PaneNode,
  type SplitPosition,
} from "#client/lib/paneTree/index.ts"
import { cn } from "#client/lib/utils.ts"
import { PANE_ATTRIBUTE, isMobileViewport } from "#client/lib/viewport.ts"
import { usePaneDragStore } from "#client/stores/paneDragStore.ts"
import { useViewportStore } from "#client/stores/viewportStore.ts"
import { ResizableHandle, ResizablePanel, ResizablePanelGroup } from "#client/components/ui/resizable.tsx"
import { SplitFitStore } from "#client/components/panes/SplitContainer.store.ts"
import type { PaneDropIntent } from "#client/components/panes/paneDropGeometry.ts"


export interface SplitContainerProps {
  layout: PaneLayout
  renderPane: (pane: PaneLeaf, isFocused: boolean) => ReactNode
  onFocusPane: (paneId: string) => void
  onResizeGroup: (groupId: string, sizes: number[]) => void
}

const LONE_PANE_GROUP_ID = "lone-pane"

function asGroup(root: PaneNode): PaneGroup {
  return isGroup(root) ? root : { kind: "group", id: LONE_PANE_GROUP_ID, direction: "horizontal", children: [root], sizes: [1] }
}

function toPercent(fraction: number): string {
  return `${fraction * 100}%`
}

interface NodeViewProps extends Omit<SplitContainerProps, "layout"> {
  node: PaneNode
  focusedPaneId: string | null
  fitted: FittedPaneTree | null
}

function renderKeyOf(fitted: FittedPaneTree | null, node: PaneNode): string {
  return fitted?.renderKeys.get(node.id) ?? node.id
}

function GroupView({ node, ...rest }: NodeViewProps & { node: PaneGroup }) {
  const { onResizeGroup, fitted } = rest
  const groupRef = useGroupRef()
  const axis = axisOf(node.direction)

  const keys = useMemo(() => node.children.map((child) => renderKeyOf(fitted, child)), [fitted, node.children])

  const handleLayoutChanged = useCallback(
    (next: Layout) => {
      if (node.id === LONE_PANE_GROUP_ID) return
      const display = keys.map((key) => (next[key] ?? 0) / 100)
      if (!display.some((size) => size > 0)) return
      onResizeGroup(node.id, fitted ? toSourceSizes(fitted, node.id, display) : display)
    },
    [fitted, keys, node.id, onResizeGroup],
  )

  useEffect(() => {
    const group = groupRef.current
    if (!group) return
    const current = group.getLayout()
    const registered = Object.keys(current)
    if (registered.length !== keys.length || keys.some((key) => current[key] === undefined)) return
    const target: Layout = Object.fromEntries(keys.map((key, index) => [key, (node.sizes[index] ?? 0) * 100]))
    if (keys.some((key) => Math.abs((current[key] ?? 0) - (target[key] ?? 0)) > 0.5)) group.setLayout(target)
  }, [groupRef, keys, node.sizes])

  return (
    <ResizablePanelGroup
      orientation={node.direction}
      className="min-h-0 min-w-0"
      groupRef={groupRef}
      onLayoutChanged={handleLayoutChanged}
    >
      {node.children.map((child, index) => (
        <Fragment key={keys[index]}>
          <ResizablePanel
            id={keys[index]}
            defaultSize={toPercent(node.sizes[index] ?? 1 / node.children.length)}
            minSize={requiredExtent(child)[axis]}
            className="min-h-0 min-w-0"
          >
            <NodeView {...rest} node={child} />
          </ResizablePanel>
          {index < node.children.length - 1 ? (
            <ResizableHandle withHandle orientation={node.direction} />
          ) : null}
        </Fragment>
      ))}
    </ResizablePanelGroup>
  )
}

function PaneView({ node, focusedPaneId, renderPane, onFocusPane }: NodeViewProps & { node: PaneLeaf }) {
  const isFocused = focusedPaneId === node.id
  const handleFocus = useCallback(() => onFocusPane(node.id), [node.id, onFocusPane])

  const { setNodeRef } = useDroppable({ id: node.id })
  const isDropTarget = usePaneDragStore((state) => state.overPaneId === node.id)
  const intent = usePaneDragStore((state) => state.intent)

  return (
    <div
      ref={setNodeRef}
      {...{ [PANE_ATTRIBUTE]: node.id }}
      data-pane-focused={isFocused ? "true" : "false"}
      className={cn("relative flex h-full min-h-0 min-w-0 flex-col overflow-hidden")}
      onPointerDownCapture={handleFocus}
      onFocusCapture={isFocused ? undefined : handleFocus}
    >
      {renderPane(node, isFocused)}
      {isDropTarget && intent ? <PaneDropIndicator intent={intent} /> : null}
    </div>
  )
}

const DROP_ZONE_CLASS: Record<SplitPosition, string> = {
  left: "inset-y-0 left-0 w-1/2",
  right: "inset-y-0 right-0 w-1/2",
  top: "inset-x-0 top-0 h-1/2",
  bottom: "inset-x-0 bottom-0 h-1/2",
}

function PaneDropIndicator({ intent }: { intent: PaneDropIntent }) {
  return (
    <div
      aria-hidden="true"
      data-pane-drop={intent.kind === "merge" ? "merge" : `split-${intent.position}`}
      className={cn(
        "pointer-events-none absolute z-10 border border-destructive bg-destructive/[0.08]",
        intent.kind === "merge" ? "inset-0" : DROP_ZONE_CLASS[intent.position],
      )}
    />
  )
}

function NodeView(props: NodeViewProps) {
  return isGroup(props.node) ? (
    <GroupView {...props} node={props.node} />
  ) : (
    <PaneView {...props} node={props.node} />
  )
}

export function SplitContainer(props: SplitContainerProps) {
  return (
    <SplitFitStore.Provider init={undefined}>
      <FittedSplit {...props} />
    </SplitFitStore.Provider>
  )
}

function FittedSplit({ layout, ...rest }: SplitContainerProps) {
  const viewportWidth = useViewportStore((state) => state.width)
  const isMobile = isMobileViewport(viewportWidth)
  const containerRef = useRef<HTMLDivElement>(null)
  const extent = SplitFitStore.useScopedStore((state) => state.extent)
  const anchors = SplitFitStore.useScopedStore((state) => state.anchors)
  const measureExtent = SplitFitStore.useScopedStore((state) => state.measureExtent)
  const rememberAnchors = SplitFitStore.useScopedStore((state) => state.rememberAnchors)

  useLayoutEffect(() => {
    const element = containerRef.current
    if (!element) return
    const update = () => measureExtent(element.clientWidth, element.clientHeight)
    const observer = new ResizeObserver(update)
    observer.observe(element)
    update()
    return () => observer.disconnect()
  }, [measureExtent])

  const mobilePane = useMemo(
    () => (isMobile ? foldPanes(layout.root, layout.focusedPaneId) : null),
    [isMobile, layout],
  )

  const fitted = useMemo(
    () => (isMobile || !extent ? null : fitPaneTree(layout.root, layout.focusedPaneId, extent, anchors)),
    [anchors, extent, isMobile, layout],
  )

  useEffect(() => {
    if (fitted) rememberAnchors(fitted.anchors)
  }, [fitted, rememberAnchors])

  if (mobilePane) {
    return (
      <div ref={containerRef} data-pane-mobile="true" className="flex h-full min-h-0 min-w-0 flex-col">
        <NodeView {...rest} node={mobilePane} focusedPaneId={mobilePane.id} fitted={null} />
      </div>
    )
  }

  const root = fitted?.root ?? layout.root
  return (
    <div ref={containerRef} data-pane-folded={fitted && fitted.anchors.size > 0 ? "true" : undefined} className="flex h-full w-full min-h-0 min-w-0 flex-col">
      <GroupView {...rest} node={asGroup(root)} focusedPaneId={layout.focusedPaneId} fitted={fitted} />
    </div>
  )
}
