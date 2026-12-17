import type { PluginContext } from "@kanna/plugin"
import { CLIENT_PKG_MARKER, shout } from "kanna-fixture-client-pkg"
import { roundTrip } from "#server/__fixtures__/plugins/with-deps/compress.server.ts"
import { compress } from "#server/__fixtures__/plugins/with-deps/compress.shared.ts"

export default function contribute(plugin: PluginContext) {
  plugin.handle(compress, roundTrip)
  plugin.addCommandCenterItem({ name: "shout", description: shout("shout"), prompt: CLIENT_PKG_MARKER })
  return () => {}
}
