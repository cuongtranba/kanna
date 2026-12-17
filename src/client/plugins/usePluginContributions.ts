import { useEffect } from "react"
import { loadPluginContributionsFromServer } from "#client/plugins/loadPluginContributions.ts"
import { usePluginContributionsStore } from "#client/stores/pluginContributionsStore.ts"
import { selectPluginsEnabled, useAppSettingsStore } from "#client/stores/appSettingsStore.ts"
import { log } from "#shared/log.ts"
import { useOptionalKannaSocket } from "#client/app/KannaSocketProvider.tsx"

export function usePluginContributions(
  reloadToken: string = "",
  load: typeof loadPluginContributionsFromServer = loadPluginContributionsFromServer,
): void {
  const enabled = useAppSettingsStore(selectPluginsEnabled)
  const commands = useOptionalKannaSocket()

  useEffect(() => {
    const { setContributions, clearContributions } = usePluginContributionsStore.getState()

    if (!enabled) {
      clearContributions()
      return
    }

    let cancelled = false
    void load(reloadToken, commands)
      .then((loaded) => {
        if (cancelled) return
        setContributions(loaded)
        for (const failure of loaded.failures) {
          log.warn("[kanna/plugins] plugin failed to load", failure.pluginId, failure.message)
        }
      })
      .catch((error) => {
        if (cancelled) return
        log.warn("[kanna/plugins] contribution load failed", String(error))
      })

    return () => {
      cancelled = true
    }
  }, [enabled, reloadToken, load, commands])
}
