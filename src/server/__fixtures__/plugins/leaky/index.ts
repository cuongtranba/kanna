import type { PluginContext } from "@kanna/plugin"
import { LEAKED_SECRET_MARKER } from "#server/__fixtures__/plugins/leaky/secret.server.ts"

export default function contribute(plugin: PluginContext) {
  plugin.addSurface("main", () => LEAKED_SECRET_MARKER)
  return () => {}
}
