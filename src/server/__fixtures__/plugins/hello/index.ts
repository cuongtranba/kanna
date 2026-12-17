import type { PluginContext } from "@kanna/plugin"
import { HelloPanel } from "#server/__fixtures__/plugins/hello/panel.client.tsx"
import { createGreeting } from "#server/__fixtures__/plugins/hello/greeting.server.ts"
import { greeting } from "#server/__fixtures__/plugins/hello/greeting.shared.ts"

export default function contribute(plugin: PluginContext) {
  plugin.handle(greeting, createGreeting)
  plugin.addSurface("main", HelloPanel)
  plugin.addSidebarItem({ id: "main", title: "Hello", icon: "Blocks", surface: "main" })
  plugin.addCommandCenterItem({
    name: "greet",
    description: "Ask for a greeting",
    prompt: "Greet the user warmly.",
  })
  return () => {}
}
