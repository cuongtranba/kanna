import { selectLiveBlock, useLiveBlockStore as useShippedLiveBlockStore } from "#client/stores/liveBlockStore.ts"
import { useHeldSelector, useIsShown } from "#e2e/research/gpu-rendering/lab/chat/shownContext.ts"
import { chatVariant } from "#e2e/research/gpu-rendering/lab/chat/variant.ts"

type LiveBlockState = ReturnType<typeof useShippedLiveBlockStore.getState>

function useHeldLiveBlockStore<Selected>(select: (state: LiveBlockState) => Selected): Selected {
  const isShown = useIsShown()
  return useShippedLiveBlockStore(useHeldSelector(select, isShown || chatVariant().hiddenFollows))
}

export { selectLiveBlock }
export const useLiveBlockStore = Object.assign(useHeldLiveBlockStore, useShippedLiveBlockStore)
