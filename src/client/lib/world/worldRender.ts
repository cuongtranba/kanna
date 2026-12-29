import type { KannaStatus } from "#shared/types.ts"
import { statusLabel } from "#client/lib/statusLabel.ts"
import {
  NPC_HALF,
  PLAYER_HALF,
  type World,
  type WorldBuilding,
  type WorldNpc,
  type WorldPlayer,
  type WorldPoint,
  type WorldTarget,
} from "#client/lib/world/worldModel.ts"

export interface WorldPalette {
  readonly grass: string
  readonly speck: string
  readonly path: string
  readonly wall: string
  readonly roof: string
  readonly door: string
  readonly agent: string
  readonly player: string
  readonly ink: string
  readonly label: string
  readonly working: string
  readonly attention: string
  readonly failed: string
  readonly font: string
}

export interface WorldView {
  readonly width: number
  readonly height: number
  readonly pixelRatio: number
}

export interface WorldCamera {
  readonly left: number
  readonly top: number
  readonly zoom: number
}

export interface WorldScene {
  readonly world: World
  readonly player: WorldPlayer
  readonly target: WorldTarget | null
  readonly timeMs: number
  readonly still: boolean
}

const CSS_PIXELS_PER_UNIT = 2
const SPECK_STEP = 16
const LABEL_SIZE = 7
const LABEL_LIMIT = 22
const BOB_PERIOD_MS = 420
const STEP_PERIOD_MS = 260

export function readWorldPalette(read: (name: string) => string): WorldPalette {
  const token = (name: string) => read(name).trim()
  return {
    grass: token("--world-grass"),
    speck: token("--world-speck"),
    path: token("--world-path"),
    wall: token("--world-wall"),
    roof: token("--world-roof"),
    door: token("--world-door"),
    agent: token("--world-agent"),
    player: token("--world-player"),
    ink: token("--world-ink"),
    label: token("--world-label"),
    working: token("--success"),
    attention: token("--warning"),
    failed: token("--destructive"),
    font: token("--kanna-font-body"),
  }
}

function span(focus: number, visible: number, total: number): number {
  if (visible >= total) return (total - visible) / 2
  return Math.min(Math.max(focus - visible / 2, 0), total - visible)
}

export function worldCamera(view: WorldView, world: World, focus: WorldPoint): WorldCamera {
  const zoom = CSS_PIXELS_PER_UNIT * view.pixelRatio
  return {
    zoom,
    left: span(focus.x, view.width / zoom, world.width),
    top: span(focus.y, view.height / zoom, world.height),
  }
}

export function screenToWorld(camera: WorldCamera, point: WorldPoint): WorldPoint {
  return { x: camera.left + point.x / camera.zoom, y: camera.top + point.y / camera.zoom }
}

function shorten(text: string): string {
  return text.length > LABEL_LIMIT ? `${text.slice(0, LABEL_LIMIT - 1)}…` : text
}

function drawLabel(g: CanvasRenderingContext2D, palette: WorldPalette, text: string, x: number, y: number): void {
  g.font = `${String(LABEL_SIZE)}px ${palette.font}`
  g.textAlign = "center"
  g.textBaseline = "middle"
  const width = g.measureText(text).width + 6
  g.fillStyle = palette.label
  g.fillRect(x - width / 2, y - 5, width, 10)
  g.fillStyle = palette.ink
  g.fillText(text, x, y + 0.5)
}

function drawGround(g: CanvasRenderingContext2D, palette: WorldPalette, world: World): void {
  g.fillStyle = palette.grass
  g.fillRect(0, 0, world.width, world.height)
  g.fillStyle = palette.speck
  for (let x = 0; x < world.width; x += SPECK_STEP) {
    for (let y = 0; y < world.height; y += SPECK_STEP) {
      const hash = (Math.imul(x + 11, 7919) ^ Math.imul(y + 3, 104729)) >>> 5 & 127
      if (hash < 40) g.fillRect(x + (hash % 12), y + ((hash * 7) % 12), 2, 1)
    }
  }
  g.fillStyle = palette.path
  g.fillRect(0, world.squareHeight - 14, world.width, 12)
  for (const building of world.buildings) g.fillRect(building.door.x - 5, building.door.y, 10, 26)
}

function drawBuilding(g: CanvasRenderingContext2D, palette: WorldPalette, building: WorldBuilding): void {
  const { x, y, w, h } = building.body
  g.fillStyle = palette.wall
  g.fillRect(x, y, w, h)
  g.fillStyle = palette.roof
  g.fillRect(x - 3, y - 4, w + 6, h * 0.55)
  g.fillStyle = palette.door
  g.fillRect(building.door.x - 5, building.door.y - 14, 10, 14)
  const more = building.hiddenChats > 0 ? ` +${String(building.hiddenChats)}` : ""
  drawLabel(g, palette, `${shorten(building.label)}${more}`, x + w / 2, y - 11)
}

function statusFill(palette: WorldPalette, status: KannaStatus): string | null {
  switch (status) {
    case "starting":
    case "running": return palette.working
    case "waiting_for_user": return palette.attention
    case "failed": return palette.failed
    case "idle": return null
  }
}

function drawFigure(g: CanvasRenderingContext2D, palette: WorldPalette, fill: string, x: number, y: number, half: number): void {
  g.fillStyle = palette.ink
  g.globalAlpha = 0.18
  g.fillRect(x - half, y + half - 1, half * 2, 2)
  g.globalAlpha = 1
  g.fillStyle = fill
  g.fillRect(x - half + 1, y - half + 3, half * 2 - 2, half * 2 - 3)
  g.beginPath()
  g.arc(x, y - half, half - 1, 0, Math.PI * 2)
  g.fill()
}

function drawNpc(g: CanvasRenderingContext2D, palette: WorldPalette, scene: WorldScene, npc: WorldNpc): void {
  const working = npc.status === "running" || npc.status === "starting"
  const lift = working && !scene.still ? Math.round(Math.abs(Math.sin(scene.timeMs / BOB_PERIOD_MS))) : 0
  drawFigure(g, palette, palette.agent, npc.x, npc.y - lift, NPC_HALF)
  const fill = statusFill(palette, npc.status)
  if (fill) {
    g.fillStyle = fill
    g.fillRect(npc.x - NPC_HALF + 1, npc.y - 1 - lift, NPC_HALF * 2 - 2, 3)
    drawLabel(g, palette, statusLabel(npc.status), npc.x, npc.y - NPC_HALF * 2 - 8)
  }
  if (npc.unread) {
    g.fillStyle = palette.player
    g.fillRect(npc.x + NPC_HALF - 1, npc.y - NPC_HALF * 2 + 1, 3, 3)
  }
}

function drawPlayer(g: CanvasRenderingContext2D, palette: WorldPalette, scene: WorldScene): void {
  const { player } = scene
  const lift = scene.still ? 0 : Math.floor(player.walkedMs / STEP_PERIOD_MS) % 2
  drawFigure(g, palette, palette.player, player.x, player.y - lift, PLAYER_HALF)
  const ahead = { up: [0, -1], down: [0, 1], left: [-1, 0], right: [1, 0] }[player.facing]
  g.fillStyle = palette.ink
  g.fillRect(player.x + (ahead[0] ?? 0) * 3 - 1, player.y - PLAYER_HALF - lift + (ahead[1] ?? 0) * 2 - 1, 2, 2)
}

function drawTargetName(g: CanvasRenderingContext2D, palette: WorldPalette, scene: WorldScene): void {
  const { target, world } = scene
  if (!target || target.kind !== "chat") return
  const npc = world.npcs.find((entry) => entry.chatId === target.chatId)
  if (npc) drawLabel(g, palette, shorten(target.title), npc.x, npc.y + NPC_HALF + 8)
}

export function drawWorld(g: CanvasRenderingContext2D, view: WorldView, palette: WorldPalette, scene: WorldScene): void {
  const camera = worldCamera(view, scene.world, scene.player)
  g.setTransform(1, 0, 0, 1, 0, 0)
  g.fillStyle = palette.grass
  g.fillRect(0, 0, view.width, view.height)
  g.setTransform(camera.zoom, 0, 0, camera.zoom, -Math.round(camera.left * camera.zoom), -Math.round(camera.top * camera.zoom))
  drawGround(g, palette, scene.world)
  for (const building of scene.world.buildings) drawBuilding(g, palette, building)
  const behind = scene.world.npcs.filter((npc) => npc.y <= scene.player.y)
  const front = scene.world.npcs.filter((npc) => npc.y > scene.player.y)
  for (const npc of behind) drawNpc(g, palette, scene, npc)
  drawPlayer(g, palette, scene)
  for (const npc of front) drawNpc(g, palette, scene, npc)
  drawTargetName(g, palette, scene)
}
