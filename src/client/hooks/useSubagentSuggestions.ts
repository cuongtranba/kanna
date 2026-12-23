import { useMemo } from "react"
import type { Subagent } from "#shared/types.ts"
import { useAppSettingsStore } from "#client/stores/appSettingsStore.ts"
import { matchNamespacedQuery } from "#client/lib/mentionNamespaces.ts"

export interface SubagentSuggestion {
  kind: "agent"
  subagent: Subagent
}

const EMPTY_SUBAGENTS: Subagent[] = []

export function filterSubagentSuggestions(subagents: Subagent[], query: string): SubagentSuggestion[] {
  const { namespaced, listsEverything, nameQuery: typedName } = matchNamespacedQuery(query, "agent")
  if (!namespaced && !listsEverything) return []
  const nameQuery = namespaced ? typedName : ""
  return subagents
    .filter((subagent) => subagent.name.toLowerCase().includes(nameQuery))
    .sort((left, right) => left.name.localeCompare(right.name))
    .map((subagent) => ({ kind: "agent", subagent }))
}

export function useSubagentSuggestions(args: {
  query: string
  enabled: boolean
}): { items: SubagentSuggestion[] } {
  const subagents = useAppSettingsStore((state) => state.settings?.subagents ?? EMPTY_SUBAGENTS)
  return useMemo(() => ({
    items: args.enabled ? filterSubagentSuggestions(subagents, args.query) : [],
  }), [args.enabled, args.query, subagents])
}
