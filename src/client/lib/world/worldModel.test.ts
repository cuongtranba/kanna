import { expect, test } from "vite-plus/test"
import {
  NPC_SPOTS_PER_BUILDING,
  buildWorld,
  nearestTarget,
  spawnPlayer,
  stepPlayer,
  worldTargetPath,
  type WorldChatInput,
  type WorldProjectInput,
} from "#client/lib/world/worldModel.ts"

function chat(chatId: string, status: WorldChatInput["status"] = "idle"): WorldChatInput {
  return { chatId, title: `Session ${chatId}`, status, unread: false }
}

function project(projectId: string, chats: WorldChatInput[]): WorldProjectInput {
  return { projectId, label: `Project ${projectId}`, chats }
}

test("a world has one building per project and one agent per session", () => {
  const world = buildWorld([project("p1", [chat("a"), chat("b", "running")]), project("p2", [])])
  expect(world.buildings.map((building) => building.projectId)).toEqual(["p1", "p2"])
  expect(world.npcs.map((npc) => [npc.chatId, npc.status])).toEqual([["a", "idle"], ["b", "running"]])
  expect(world.buildings.every((building) => building.hiddenChats === 0)).toBe(true)
})

test("a building shows only as many agents as it has spots and counts the rest", () => {
  const chats = Array.from({ length: NPC_SPOTS_PER_BUILDING + 3 }, (_, index) => chat(`c${String(index)}`))
  const world = buildWorld([project("p1", chats)])
  expect(world.npcs).toHaveLength(NPC_SPOTS_PER_BUILDING)
  expect(world.buildings[0]?.hiddenChats).toBe(3)
})

test("no two agents or buildings share a place", () => {
  const chats = Array.from({ length: NPC_SPOTS_PER_BUILDING }, (_, index) => chat(`c${String(index)}`))
  const world = buildWorld(Array.from({ length: 9 }, (_, index) => project(`p${String(index)}`, chats.map((entry) => chat(`${String(index)}-${entry.chatId}`)))))
  const places = [...world.npcs.map((npc) => `${String(npc.x)},${String(npc.y)}`), ...world.buildings.map((building) => `${String(building.door.x)},${String(building.door.y)}`)]
  expect(new Set(places).size).toBe(places.length)
})

test("the player walks, faces the way it moves, and stays inside the world", () => {
  const world = buildWorld([project("p1", [chat("a")])])
  const start = spawnPlayer(world)
  const moved = stepPlayer(world, start, { dx: 1, dy: 0 }, 100)
  expect(moved.x).toBeGreaterThan(start.x)
  expect(moved.facing).toBe("right")
  let player = start
  for (let frame = 0; frame < 2000; frame++) player = stepPlayer(world, player, { dx: -1, dy: -1 }, 50)
  expect(player.x).toBeGreaterThanOrEqual(0)
  expect(player.y).toBeGreaterThanOrEqual(0)
})

test("standing still changes nothing", () => {
  const world = buildWorld([project("p1", [])])
  const start = spawnPlayer(world)
  expect(stepPlayer(world, start, { dx: 0, dy: 0 }, 100)).toBe(start)
})

test("a building blocks the player", () => {
  const world = buildWorld([project("p1", [])])
  const building = world.buildings[0]
  if (!building) throw new Error("expected a building")
  let player = { ...spawnPlayer(world), x: building.body.x + building.body.w / 2, y: building.body.y - 12 }
  for (let frame = 0; frame < 200; frame++) player = stepPlayer(world, player, { dx: 0, dy: 1 }, 50)
  expect(player.y).toBeLessThan(building.body.y)
})

test("the player can talk to an agent beside it and enter a building at its door", () => {
  const world = buildWorld([project("p1", [chat("a", "waiting_for_user")])])
  const npc = world.npcs[0]
  const building = world.buildings[0]
  if (!npc || !building) throw new Error("expected an agent and a building")
  const spawn = spawnPlayer(world)
  expect(nearestTarget(world, spawn)).toBeNull()
  expect(nearestTarget(world, { ...spawn, x: npc.x + 14, y: npc.y })).toEqual({ kind: "chat", chatId: "a", title: "Session a", status: "waiting_for_user" })
  expect(nearestTarget(world, { ...spawn, x: building.door.x, y: building.door.y + 10 })).toEqual({ kind: "project", projectId: "p1", label: "Project p1" })
})

test("a target opens the session or the project it stands for", () => {
  expect(worldTargetPath({ kind: "chat", chatId: "a", title: "A", status: "idle" })).toBe("/chat/a")
  expect(worldTargetPath({ kind: "project", projectId: "p 1", label: "P" })).toBe("/projects/p%201")
})
