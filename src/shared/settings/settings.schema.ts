import { z } from "zod"
import type { AuthSettings } from "#shared/settings/auth.ts"
import { CLOUDFLARE_TUNNEL_MODES } from "#shared/settings/cloudflare-tunnel.ts"
import type { RemoteMcpSettings } from "#shared/settings/remote-mcp.ts"
import type { InstalledPluginConfig, PluginSettings } from "#shared/plugins/settings.ts"
import { FONT_SCALE_STEPS } from "#shared/design/typography.ts"
import { assertParity } from "#shared/type-parity.ts"

export const cloudflareTunnelModeSchema = z.enum(CLOUDFLARE_TUNNEL_MODES)

export const cloudflareTunnelSettingsSchema = z.object({
  enabled: z.boolean(),
  cloudflaredPath: z.string(),
  mode: cloudflareTunnelModeSchema,
})

export const pushSettingsSchema = z.object({ contactSubject: z.string() })
export const telemetrySettingsSchema = z.object({ enabled: z.boolean(), endpoint: z.string() })
export const authSettingsSchema = z.object({ sessionMaxAgeDays: z.number() })
export const uploadSettingsSchema = z.object({ maxFileSizeMb: z.number() })
export const typographySettingsSchema = z.object({ scale: z.enum(FONT_SCALE_STEPS) })
export const remoteMcpSettingsSchema = z.object({ enabled: z.boolean(), publicUrl: z.string().nullable() })
export const renderingSettingsSchema = z.object({
  holdHiddenLiveText: z.boolean(),
  highlightInWorker: z.boolean(),
  terminalWebgl: z.boolean(),
})
export const memorySettingsSchema = z.object({
  enabled: z.boolean(),
  directory: z.string(),
  extractionEnabled: z.boolean(),
  dreamEnabled: z.boolean(),
  dreamMinHours: z.number(),
  dreamMinSessions: z.number(),
})
export const pluginSettingsSchema = z.object({ enabled: z.boolean() })

export const installedPluginConfigSchema = z.object({
  id: z.string(),
  sourceDir: z.string(),
  enabled: z.boolean(),
})

assertParity<z.output<typeof authSettingsSchema>, AuthSettings>()
assertParity<z.output<typeof remoteMcpSettingsSchema>, RemoteMcpSettings>()
assertParity<z.output<typeof pluginSettingsSchema>, PluginSettings>()
assertParity<z.output<typeof installedPluginConfigSchema>, InstalledPluginConfig>()
