import { memo, useMemo } from "react"
import { useShallow } from "zustand/react/shallow"
import type { HarnessProfile } from "#shared/harness-profile.ts"
import { resolveClaudeContextWindowTokens } from "#shared/types.ts"
import { useChatTabStateStore } from "#client/app/ChatPage/ChatTabRoot.tsx"
import type { KannaState } from "#client/app/useKannaState.ts"
import { ContextWindowMeter } from "#client/components/chat-ui/ContextWindowMeter.tsx"
import { SessionTokenPill } from "#client/components/chat-ui/SessionTokenPill.tsx"
import { useComposerState } from "#client/components/chat-ui/useComposerState.ts"
import { computeSessionTotals, deriveLatestContextWindowSnapshot, overrideContextWindowMaxTokens } from "#client/lib/contextWindow.ts"
import { selectCustomModels, useAppSettingsStore } from "#client/stores/appSettingsStore.ts"

const selectTotals = (state: KannaState) =>
  computeSessionTotals(state.chatSnapshot?.messages ?? [], Object.values(state.chatSnapshot?.subagentRuns ?? {}))
const selectContextWindow = (state: KannaState) => deriveLatestContextWindowSnapshot(state.chatSnapshot?.messages ?? [])

export const ComposerUsage = memo(({ chatId, harness }: { chatId: string | null; harness: HarnessProfile | undefined }) => {
  const totals = useChatTabStateStore(useShallow(selectTotals))
  const latestContextWindow = useChatTabStateStore(useShallow(selectContextWindow))
  const { composerState } = useComposerState(chatId, harness)
  const customModels = useAppSettingsStore(selectCustomModels)
  const contextWindow = useMemo(
    () => (composerState.provider === "claude"
      ? overrideContextWindowMaxTokens(
        latestContextWindow,
        resolveClaudeContextWindowTokens(composerState.model, composerState.modelOptions.contextWindow, customModels),
      )
      : latestContextWindow),
    [composerState, customModels, latestContextWindow],
  )
  if (!totals && !contextWindow) return null
  return (
    <div className="flex shrink-0 items-center gap-2 max-md:contents">
      {totals ? <SessionTokenPill totals={totals} /> : null}
      {contextWindow ? <ContextWindowMeter usage={contextWindow} /> : null}
    </div>
  )
})
