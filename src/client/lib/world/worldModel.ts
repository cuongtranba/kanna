import type { KannaStatus, SidebarData } from "#shared/types.ts"
import { allProjectGroups } from "#shared/sidebar-data.ts"
import { chatPath, projectPath } from "#client/lib/paneTree/index.ts"
import { projectOwnerLabels } from "#client/lib/sessionIndex.ts"

export interface WorldChatInput {
  readonly chatId: string
  readonly title: string
  readonly status: KannaStatus
  readonly unread: boolean
}

export interface WorldProjectInput {
  readonly projectId: string
  readonly label: string
  readonly chats: readonly WorldChatInput[]
}

export interface WorldPoint {
  readonly x: number
  readonly y: number
}

export interface WorldRect extends WorldPoint {
  readonly w: number
  readonly h: number
}

export interface WorldBuilding {
  readonly projectId: string
  readonly label: string
  readonly body: WorldRect
  readonly door: WorldPoint
  readonly hiddenChats: number
}

export interface WorldNpc extends WorldChatInput, WorldPoint {}

export interface World {
  readonly width: number
  readonly height: number
  readonly squareHeight: number
  readonly buildings: readonly WorldBuilding[]
  readonly npcs: readonly WorldNpc[]
}

export type WorldFacing = "up" | "down" | "left" | "right"

export interface WorldPlayer extends WorldPoint {
  readonly facing: WorldFacing
  readonly walkedMs: number
}

export interface WorldMove {
  readonly dx: number
  readonly dy: number
}

export type WorldTarget =
  | { readonly kind: "chat"; readonly chatId: string; readonly title: string; readonly status: KannaStatus }
  | { readonly kind: "project"; readonly projectId: string; readonly label: string }

export const PLAYER_HALF = 5
export const NPC_HALF = 6

const PLOT_W = 144
const PLOT_H = 128
const PLOTS_PER_ROW = 4
const MARGIN = 32
const SQUARE_H = 48
const BUILDING: WorldRect = { x: 32, y: 16, w: 80, h: 48 }
const NPC_SPOTS: readonly WorldPoint[] = [
  { x: 56, y: 96 },
  { x: 88, y: 96 },
  { x: 24, y: 96 },
  { x: 120, y: 96 },
  { x: 40, y: 116 },
  { x: 104, y: 116 },
]
const WALK_SPEED_PER_MS = 0.09
const LONGEST_STEP_MS = 50
const REACH = 22

export const NPC_SPOTS_PER_BUILDING = NPC_SPOTS.length

export function buildWorld(projects: readonly WorldProjectInput[]): World {
  const buildings: WorldBuilding[] = []
  const npcs: WorldNpc[] = []
  projects.forEach((project, index) => {
    const originX = MARGIN + (index % PLOTS_PER_ROW) * PLOT_W
    const originY = SQUARE_H + Math.floor(index / PLOTS_PER_ROW) * PLOT_H
    const body = { x: originX + BUILDING.x, y: originY + BUILDING.y, w: BUILDING.w, h: BUILDING.h }
    buildings.push({
      projectId: project.projectId,
      label: project.label,
      body,
      door: { x: body.x + body.w / 2, y: body.y + body.h },
      hiddenChats: Math.max(0, project.chats.length - NPC_SPOTS.length),
    })
    NPC_SPOTS.forEach((spot, spotIndex) => {
      const chat = project.chats[spotIndex]
      if (chat) npcs.push({ ...chat, x: originX + spot.x, y: originY + spot.y })
    })
  })
  const rows = Math.max(1, Math.ceil(projects.length / PLOTS_PER_ROW))
  return {
    width: MARGIN * 2 + PLOTS_PER_ROW * PLOT_W,
    height: SQUARE_H + rows * PLOT_H + MARGIN,
    squareHeight: SQUARE_H,
    buildings,
    npcs,
  }
}

export function worldFromSidebar(data: SidebarData): World {
  const groups = allProjectGroups(data)
  const labels = projectOwnerLabels(groups)
  return buildWorld(groups.map((group) => ({
    projectId: group.groupKey,
    label: labels.get(group.groupKey) ?? group.localPath,
    chats: group.chats,
  })))
}

export function spawnPlayer(world: World): WorldPlayer {
  return { x: world.width / 2, y: world.squareHeight / 2, facing: "down", walkedMs: 0 }
}

function overlaps(x: number, y: number, rect: WorldRect): boolean {
  return x + PLAYER_HALF > rect.x && x - PLAYER_HALF < rect.x + rect.w && y + PLAYER_HALF > rect.y && y - PLAYER_HALF < rect.y + rect.h
}

function blocked(world: World, x: number, y: number): boolean {
  if (x < PLAYER_HALF || y < PLAYER_HALF || x > world.width - PLAYER_HALF || y > world.height - PLAYER_HALF) return true
  if (world.buildings.some((building) => overlaps(x, y, building.body))) return true
  return world.npcs.some((npc) => overlaps(x, y, { x: npc.x - NPC_HALF, y: npc.y - NPC_HALF, w: NPC_HALF * 2, h: NPC_HALF * 2 }))
}

function facingOf(move: WorldMove): WorldFacing {
  if (Math.abs(move.dx) > Math.abs(move.dy)) return move.dx > 0 ? "right" : "left"
  return move.dy > 0 ? "down" : "up"
}

export function stepPlayer(world: World, player: WorldPlayer, move: WorldMove, dtMs: number): WorldPlayer {
  const length = Math.hypot(move.dx, move.dy)
  if (length === 0) return player
  const elapsed = Math.min(dtMs, LONGEST_STEP_MS)
  const distance = WALK_SPEED_PER_MS * elapsed
  const nextX = player.x + (move.dx / length) * distance
  const nextY = player.y + (move.dy / length) * distance
  const x = blocked(world, nextX, player.y) ? player.x : nextX
  const y = blocked(world, x, nextY) ? player.y : nextY
  return { x, y, facing: facingOf(move), walkedMs: player.walkedMs + elapsed }
}

export function nearestTarget(world: World, player: WorldPoint): WorldTarget | null {
  let best: WorldTarget | null = null
  let bestDistance = REACH
  for (const npc of world.npcs) {
    const distance = Math.hypot(npc.x - player.x, npc.y - player.y)
    if (distance > bestDistance) continue
    bestDistance = distance
    best = { kind: "chat", chatId: npc.chatId, title: npc.title, status: npc.status }
  }
  for (const building of world.buildings) {
    const distance = Math.hypot(building.door.x - player.x, building.door.y - player.y)
    if (distance > bestDistance) continue
    bestDistance = distance
    best = { kind: "project", projectId: building.projectId, label: building.label }
  }
  return best
}

export function worldTargetKey(target: WorldTarget | null): string {
  if (!target) return ""
  return target.kind === "chat" ? `chat:${target.chatId}:${target.status}:${target.title}` : `project:${target.projectId}:${target.label}`
}

export function worldTargetPath(target: WorldTarget): string {
  return target.kind === "chat" ? chatPath(target.chatId) : projectPath(target.projectId)
}
