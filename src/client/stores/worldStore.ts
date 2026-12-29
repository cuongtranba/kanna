import { create } from "zustand"
import {
  nearestTarget,
  spawnPlayer,
  stepPlayer,
  worldTargetKey,
  type World,
  type WorldMove,
  type WorldPlayer,
  type WorldTarget,
} from "#client/lib/world/worldModel.ts"

interface WorldState {
  player: WorldPlayer | null
  target: WorldTarget | null
  advance(world: World, move: WorldMove, dtMs: number): WorldPlayer
}

export const useWorldStore = create<WorldState>()((set, get) => ({
  player: null,
  target: null,
  advance: (world, move, dtMs) => {
    const state = get()
    const player = stepPlayer(world, state.player ?? spawnPlayer(world), move, dtMs)
    const nearest = nearestTarget(world, player)
    const target = worldTargetKey(nearest) === worldTargetKey(state.target) ? state.target : nearest
    if (player !== state.player || target !== state.target) set({ player, target })
    return player
  },
}))
