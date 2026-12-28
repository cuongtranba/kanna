import { useMemo } from "react"
import { selectPluginsEnabled, useAppSettingsStore } from "#client/stores/appSettingsStore.ts"
import { selectPluginSidebarItems, usePluginContributionsStore } from "#client/stores/pluginContributionsStore.ts"
import { visibleSettingsSidebarItems } from "#client/app/settingsSections.ts"
import type { WorkspacePages } from "#client/app/workspaceCommands.ts"

export function useWorkspacePages(): WorkspacePages {
  const pluginsEnabled = useAppSettingsStore(selectPluginsEnabled)
  const pluginItems = usePluginContributionsStore(selectPluginSidebarItems)
  return useMemo(
    () => ({ settingsSections: visibleSettingsSidebarItems(pluginsEnabled), pluginItems }),
    [pluginItems, pluginsEnabled],
  )
}
