import { useMemo } from "react"
import { create } from "zustand"
import type { LiveBlock } from "#shared/live-block.ts"
import { omitKey } from "#client/lib/recordOps.ts"
import { useHeldRead } from "#client/stores/heldRead.ts"

interface LiveBlockState {
  byChat: Record<string, LiveBlock>
  setLiveBlock(chatId: string, block: LiveBlock | null): void
}

export const useLiveBlockStore = create<LiveBlockState>()((set) => ({
  byChat: {},
  setLiveBlock: (chatId, block) =>
    set((state) => {
      if (block === null) {
        if (!(chatId in state.byChat)) return state
        return { byChat: omitKey(state.byChat, chatId) }
      }
      return { byChat: { ...state.byChat, [chatId]: block } }
    }),
}))

export function useLiveBlock(chatId: string | null, isFollowing: boolean): LiveBlock | null {
  const source = useMemo(() => ({
    subscribe: useLiveBlockStore.subscribe,
    read: () => (chatId === null ? null : (useLiveBlockStore.getState().byChat[chatId] ?? null)),
    canHold: () => true,
  }), [chatId])
  return useHeldRead(source, isFollowing)
}
