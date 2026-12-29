import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, type KeyboardEvent, type PointerEvent } from "react"
import { useNavigate } from "react-router-dom"
import { domAdapter } from "#client/adapters/dom.adapter.ts"
import { timerAdapter } from "#client/adapters/timer.adapter.ts"
import { Button } from "#client/components/ui/button.tsx"
import { Kbd } from "#client/components/ui/kbd.tsx"
import { WorkspaceHeader, type WorkspaceCrumb } from "#client/components/workspace/WorkspaceHeader.tsx"
import { useOptionalResolvedTheme } from "#client/hooks/useTheme.tsx"
import { prefersReducedMotion } from "#client/lib/motion/index.ts"
import { statusLabel } from "#client/lib/statusLabel.ts"
import {
  spawnPlayer,
  worldFromSidebar,
  worldTargetPath,
  type World,
  type WorldMove,
  type WorldPoint,
  type WorldTarget,
} from "#client/lib/world/worldModel.ts"
import {
  drawWorld,
  readWorldPalette,
  screenToWorld,
  worldCamera,
  type WorldPalette,
  type WorldView,
} from "#client/lib/world/worldRender.ts"
import type { DomPort } from "#client/ports/domPort.ts"
import type { TimerPort } from "#client/ports/timerPort.ts"
import { useKannaStateStore } from "#client/stores/kannaStateStore.ts"
import { useWorldStore } from "#client/stores/worldStore.ts"

const WORLD_CRUMBS: readonly WorkspaceCrumb[] = [{ label: "World", icon: "cube" }]
const ARRIVED_WITHIN = 2
const STEER_KEYS: Readonly<Record<string, WorldMove>> = {
  arrowup: { dx: 0, dy: -1 },
  w: { dx: 0, dy: -1 },
  arrowdown: { dx: 0, dy: 1 },
  s: { dx: 0, dy: 1 },
  arrowleft: { dx: -1, dy: 0 },
  a: { dx: -1, dy: 0 },
  arrowright: { dx: 1, dy: 0 },
  d: { dx: 1, dy: 0 },
}
const ACT_KEYS: ReadonlySet<string> = new Set(["e", "enter", " "])
const STILL: WorldMove = { dx: 0, dy: 0 }

function heldMove(held: ReadonlySet<string>): WorldMove {
  let dx = 0
  let dy = 0
  for (const key of held) {
    dx += STEER_KEYS[key]?.dx ?? 0
    dy += STEER_KEYS[key]?.dy ?? 0
  }
  return dx === 0 && dy === 0 ? STILL : { dx, dy }
}

function moveToward(from: WorldPoint, to: WorldPoint | null): WorldMove {
  if (!to) return STILL
  const dx = to.x - from.x
  const dy = to.y - from.y
  return Math.hypot(dx, dy) <= ARRIVED_WITHIN ? STILL : { dx, dy }
}

function fitCanvas(canvas: HTMLCanvasElement): WorldView {
  const pixelRatio = Math.max(1, Math.round(devicePixelRatio))
  const width = Math.round(canvas.clientWidth * pixelRatio)
  const height = Math.round(canvas.clientHeight * pixelRatio)
  if (canvas.width !== width) canvas.width = width
  if (canvas.height !== height) canvas.height = height
  return { width, height, pixelRatio }
}

function targetAction(target: WorldTarget): string {
  return target.kind === "chat" ? `Talk to ${target.title} · ${statusLabel(target.status)}` : `Enter ${target.label}`
}

const PROMPT_NOTE = "max-w-full break-words rounded-[9px] border border-border bg-card px-3 py-2 text-sm text-muted-foreground"

function WorldPrompt({ empty, target, onAct }: { readonly empty: boolean; readonly target: WorldTarget | null; readonly onAct: () => void }) {
  if (empty) return <p role="status" className={PROMPT_NOTE}>No projects yet. Open a project and its building appears here, with one agent for each session.</p>
  if (!target) return <p className={PROMPT_NOTE}>Walk with the arrow keys or W A S D, or click where to go. Stand by an agent or a door to act.</p>
  return (
    <Button onClick={onAct} className="pointer-events-auto max-w-full gap-2">
      <span className="min-w-0 truncate">{targetAction(target)}</span>
      <Kbd className="shrink-0 text-kbd-on-primary">E</Kbd>
    </Button>
  )
}

export interface WorldPageProps {
  readonly timer?: TimerPort
  readonly dom?: DomPort
}

export function WorldScreen({ world, onOpen, timer = timerAdapter, dom = domAdapter }: WorldPageProps & { readonly world: World; readonly onOpen: (path: string) => void }) {
  const regionRef = useRef<HTMLDivElement>(null)
  const canvasRef = useRef<HTMLCanvasElement>(null)
  const paletteRef = useRef<WorldPalette | null>(null)
  const heldRef = useRef<Set<string>>(new Set())
  const destinationRef = useRef<WorldPoint | null>(null)
  const resolvedTheme = useOptionalResolvedTheme()
  const target = useWorldStore((state) => state.target)
  const still = prefersReducedMotion(dom)

  useLayoutEffect(() => {
    const canvas = canvasRef.current
    if (!canvas) return
    const style = getComputedStyle(canvas)
    paletteRef.current = readWorldPalette((name) => style.getPropertyValue(name))
  }, [resolvedTheme])

  useEffect(() => {
    regionRef.current?.focus()
  }, [])

  useEffect(() => {
    const canvas = canvasRef.current
    const g = canvas?.getContext("2d")
    if (!canvas || !g) return
    let frameId = 0
    let lastMs = 0
    const frame = (timeMs: number) => {
      const dtMs = lastMs === 0 ? 0 : timeMs - lastMs
      lastMs = timeMs
      const store = useWorldStore.getState()
      const before = store.player ?? spawnPlayer(world)
      const steering = heldMove(heldRef.current)
      const move = steering === STILL ? moveToward(before, destinationRef.current) : steering
      const player = store.advance(world, move, dtMs)
      if (steering !== STILL || move === STILL || (dtMs > 0 && player.x === before.x && player.y === before.y)) destinationRef.current = null
      const palette = paletteRef.current
      if (palette) drawWorld(g, fitCanvas(canvas), palette, { world, player, target: useWorldStore.getState().target, timeMs, still })
      frameId = timer.requestAnimationFrame(frame)
    }
    frameId = timer.requestAnimationFrame(frame)
    return () => timer.cancelAnimationFrame(frameId)
  }, [world, timer, still])

  const act = useCallback(() => {
    const current = useWorldStore.getState().target
    if (current) onOpen(worldTargetPath(current))
  }, [onOpen])

  const onKeyDown = useCallback((event: KeyboardEvent<HTMLDivElement>) => {
    if (event.metaKey || event.ctrlKey || event.altKey || event.target !== event.currentTarget) return
    const key = event.key.toLowerCase()
    if (STEER_KEYS[key]) {
      event.preventDefault()
      heldRef.current.add(key)
    } else if (ACT_KEYS.has(key)) {
      event.preventDefault()
      act()
    }
  }, [act])

  const onKeyUp = useCallback((event: KeyboardEvent<HTMLDivElement>) => {
    heldRef.current.delete(event.key.toLowerCase())
  }, [])

  const onBlur = useCallback(() => {
    heldRef.current.clear()
  }, [])

  const onPointerDown = useCallback((event: PointerEvent<HTMLCanvasElement>) => {
    const canvas = event.currentTarget
    const bounds = canvas.getBoundingClientRect()
    const view = fitCanvas(canvas)
    const player = useWorldStore.getState().player ?? spawnPlayer(world)
    destinationRef.current = screenToWorld(worldCamera(view, world, player), {
      x: (event.clientX - bounds.left) * view.pixelRatio,
      y: (event.clientY - bounds.top) * view.pixelRatio,
    })
    regionRef.current?.focus()
  }, [world])

  return (
    <div className="relative flex min-h-0 flex-1 flex-col bg-background text-foreground">
      <WorkspaceHeader crumbs={WORLD_CRUMBS} />
      <div
        ref={regionRef}
        role="application"
        aria-label="World. Walk with the arrow keys or W A S D, or click where to go. Press E to talk to an agent or enter a project."
        tabIndex={0}
        onKeyDown={onKeyDown}
        onKeyUp={onKeyUp}
        onBlur={onBlur}
        className="relative min-h-0 flex-1 overflow-hidden outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-inset"
      >
        <canvas ref={canvasRef} onPointerDown={onPointerDown} className="absolute inset-0 block size-full touch-none [image-rendering:pixelated]" />
        <div className="pointer-events-none absolute inset-x-0 bottom-4 flex justify-center px-4">
          <WorldPrompt empty={world.buildings.length === 0} target={target} onAct={act} />
        </div>
      </div>
    </div>
  )
}

export function WorldPage({ timer, dom }: WorldPageProps) {
  const navigate = useNavigate()
  const sidebarData = useKannaStateStore((state) => state.sidebarData)
  const world = useMemo(() => worldFromSidebar(sidebarData), [sidebarData])
  const onOpen = useCallback((path: string) => {
    navigate(path)
  }, [navigate])
  return <WorldScreen world={world} onOpen={onOpen} timer={timer} dom={dom} />
}
