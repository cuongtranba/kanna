import { useMemo } from "react"
import { selectInstalledPlugins, selectPluginsEnabled, useAppSettingsStore } from "#client/stores/appSettingsStore.ts"
import { useOptionalKannaSocket } from "#client/app/KannaSocketProvider.tsx"
import { buildKannaPluginsSectionHandlers, KannaPluginsSection } from "#client/app/KannaPluginsSection.tsx"

export function KannaPluginsSettingsBranch() {
  const pluginsEnabled = useAppSettingsStore(selectPluginsEnabled)
  const plugins = useAppSettingsStore(selectInstalledPlugins)
  const socket = useOptionalKannaSocket()
  const handlers = useMemo(() => buildKannaPluginsSectionHandlers(socket), [socket])
  if (!pluginsEnabled) return null
  return <KannaPluginsSection plugins={plugins} handlers={handlers} />
}
