import { useCallback, useMemo } from "react"
import { harnessOf, type HarnessProfile } from "#shared/harness-profile.ts"
import { projectGroupIn } from "#shared/sidebar-data.ts"
import type { SidebarData } from "#shared/types.ts"
import type { ComposerPreferences } from "#client/components/chat-ui/ComposerPreferences.tsx"
import type { EnvironmentChoice } from "#client/components/chat-ui/EnvironmentPicker.tsx"
import { useSeededComposer } from "#client/components/chat-ui/useComposerState.ts"
import { catalogWithProvider, useLiveProviderCatalog, useProviderCatalog } from "#client/app/useProviderCatalog.ts"
import { chooseSeededModel, seededComposerState } from "#client/lib/harnessDefaults.ts"
import { newSessionComposerId, type ComposerState } from "#client/stores/chatPreferencesStore.ts"
import { useKannaStateStore } from "#client/stores/kannaStateStore.ts"
import { selectNewSessionEnvironment, useNewSessionStore } from "#client/stores/newSessionStore.ts"

function harnessIn(sidebarData: SidebarData, projectId: string): HarnessProfile {
  return harnessOf(projectGroupIn(sidebarData, projectId))
}

export function newSessionComposerFor(owner: string): ComposerState {
  return seededComposerState(newSessionComposerId(owner), harnessIn(useKannaStateStore.getState().sidebarData, owner))
}

export function useNewSessionPreferences(owner: string): ComposerPreferences {
  const composerId = newSessionComposerId(owner)
  const catalog = useLiveProviderCatalog(useProviderCatalog())
  const harness = useKannaStateStore((state) => harnessIn(state.sidebarData, owner))
  const state = useSeededComposer(composerId, harness)
  const { provider } = state
  const chooseModel = useCallback(
    (model: string) => chooseSeededModel(composerId, harness, provider, model),
    [composerId, harness, provider],
  )
  const environmentId = useNewSessionStore(selectNewSessionEnvironment(owner))
  const environment = useMemo<EnvironmentChoice>(
    () => ({ environmentId, pending: false, choose: (next) => useNewSessionStore.getState().chooseEnvironment(owner, next) }),
    [environmentId, owner],
  )
  return useMemo(
    () => ({ state, availableProviders: catalogWithProvider(catalog, provider), chooseModel, environment }),
    [state, catalog, provider, chooseModel, environment],
  )
}
