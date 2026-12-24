import { useCallback } from "react"
import { harnessOf, type HarnessProfile } from "#shared/harness-profile.ts"
import { projectGroupIn } from "#shared/sidebar-data.ts"
import type { AgentProvider, SidebarData } from "#shared/types.ts"
import { useSeededComposer } from "#client/components/chat-ui/useComposerState.ts"
import { chooseSeededModel, seededComposerState } from "#client/lib/harnessDefaults.ts"
import { newSessionComposerId, useChatPreferencesStore, type ComposerState } from "#client/stores/chatPreferencesStore.ts"
import { useKannaStateStore } from "#client/stores/kannaStateStore.ts"
import { UNASSIGNED_OWNER } from "#client/stores/sessionScopeStore.ts"

export interface NewSessionComposer {
  composer: ComposerState | null
  chooseAgent: (provider: AgentProvider | null) => void
  chooseModel: (provider: AgentProvider, model: string) => void
}

function harnessIn(sidebarData: SidebarData, projectId: string): HarnessProfile {
  return harnessOf(projectGroupIn(sidebarData, projectId))
}

function followsFoundProject(chatStates: Readonly<Record<string, ComposerState>>, owner: string): boolean {
  return owner === UNASSIGNED_OWNER && chatStates[newSessionComposerId(owner)] === undefined
}

export function newSessionComposerFor(owner: string, projectId: string): ComposerState {
  const source = followsFoundProject(useChatPreferencesStore.getState().chatStates, owner) ? projectId : owner
  return seededComposerState(newSessionComposerId(source), harnessIn(useKannaStateStore.getState().sidebarData, source))
}

export function useNewSessionComposer(owner: string): NewSessionComposer {
  const composerId = newSessionComposerId(owner)
  const harness = useKannaStateStore((state) => harnessIn(state.sidebarData, owner))
  const undecided = useChatPreferencesStore((state) => followsFoundProject(state.chatStates, owner))
  const seeded = useSeededComposer(composerId, harness)

  const chooseAgent = useCallback((provider: AgentProvider | null) => {
    const store = useChatPreferencesStore.getState()
    if (provider === null) store.forgetChats([composerId])
    else store.resetChatComposerFromProvider(composerId, provider)
  }, [composerId])

  const chooseModel = useCallback(
    (provider: AgentProvider, model: string) => chooseSeededModel(composerId, harness, provider, model),
    [composerId, harness],
  )

  return { composer: undecided ? null : seeded, chooseAgent, chooseModel }
}
