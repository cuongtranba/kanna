import { PluginsFooterSection } from "./PluginsFooterSection"
import { selectPluginFooterPanels, usePluginContributionsStore } from "#client/stores/pluginContributionsStore.ts"
import type { PluginTheme } from "#client/plugins/contributionRegistry.ts"

export const PLUGIN_THEME: PluginTheme = { colors: { foreground: "var(--foreground)" } }

export function PluginsFooterSlot() {
  const panels = usePluginContributionsStore(selectPluginFooterPanels)
  return <PluginsFooterSection panels={panels} theme={PLUGIN_THEME} />
}
