import { useMemo } from "react"
import { buildBeaconMentionIndex } from "#shared/beacon-alias.ts"
import { matchNamespacedQuery } from "#client/lib/mentionNamespaces.ts"
import type { BeaconConfig } from "#shared/beacon-config.ts"
import { selectCustomBeacons, useAppSettingsStore } from "#client/stores/appSettingsStore.ts"

export interface BeaconSuggestion {
  kind: "beacon"
  beaconId: string
  handle: string
  alias: string | null
  hostname: string
}

const EMPTY_SUGGESTIONS: BeaconSuggestion[] = []

export function filterBeaconSuggestions(
  beacons: readonly BeaconConfig[],
  query: string,
): BeaconSuggestion[] {
  const { handleByBeaconId } = buildBeaconMentionIndex(beacons)
  const { listsEverything, nameQuery } = matchNamespacedQuery(query, "beacon")

  const matches: BeaconSuggestion[] = []
  for (const beacon of beacons) {
    const handle = handleByBeaconId.get(beacon.id)
    if (handle === undefined) continue
    const hit = listsEverything
      || handle.includes(nameQuery)
      || (beacon.alias ?? "").includes(nameQuery)
      || beacon.label.toLowerCase().includes(nameQuery)
    if (!hit) continue
    matches.push({
      kind: "beacon",
      beaconId: beacon.id,
      handle,
      alias: beacon.alias ?? null,
      hostname: beacon.label,
    })
  }
  return matches.sort((left, right) => left.handle.localeCompare(right.handle))
}

export function useBeaconSuggestions(args: {
  query: string
  enabled: boolean
}): { items: BeaconSuggestion[] } {
  const beacons = useAppSettingsStore(selectCustomBeacons)
  return useMemo(() => {
    if (!args.enabled) return { items: EMPTY_SUGGESTIONS }
    return { items: filterBeaconSuggestions(beacons, args.query) }
  }, [args.enabled, args.query, beacons])
}
