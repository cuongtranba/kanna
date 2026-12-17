import type { PluginContext } from "@kanna/plugin"
import { ThrowingPanel } from "#server/__fixtures__/plugins/throwing/panel.client.tsx"

export default function contribute(plugin: PluginContext) {
  plugin.addSurface("main", ThrowingPanel)
  plugin.addSidebarItem({ id: "main", title: "Throwing", icon: "Blocks", surface: "main" })
  return () => {}
}
