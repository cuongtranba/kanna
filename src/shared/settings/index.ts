export type { AuthSettings } from "#shared/settings/auth.ts"
export {
  AUTH_DEFAULTS,
  AUTH_SESSION_MAX_AGE_DAYS_BOUND,
  AUTH_SESSION_MAX_AGE_DAYS_MAX,
  AUTH_SESSION_MAX_AGE_DAYS_MIN,
  normalizeAuthSettings,
} from "#shared/settings/auth.ts"

export type {
  CloudflareTunnelMode,
  CloudflareTunnelRecord,
  CloudflareTunnelSettings,
  CloudflareTunnelState,
} from "#shared/settings/cloudflare-tunnel.ts"
export {
  CLOUDFLARE_TUNNEL_DEFAULTS,
  normalizeCloudflareTunnelSettings,
} from "#shared/settings/cloudflare-tunnel.ts"

export type { PushSettings } from "#shared/settings/push.ts"
export { PUSH_DEFAULTS, normalizePushSettings } from "#shared/settings/push.ts"

export type { RemoteMcpSettings } from "#shared/settings/remote-mcp.ts"
export {
  REMOTE_MCP_SETTINGS_DEFAULTS,
  normalizeRemoteMcpPublicUrl,
  normalizeRemoteMcpSettings,
} from "#shared/settings/remote-mcp.ts"

export type { MemorySettings } from "#shared/settings/memory.ts"
export {
  MEMORY_DISABLE_ENV,
  MEMORY_DREAM_MIN_HOURS_BOUND,
  MEMORY_DREAM_MIN_SESSIONS_BOUND,
  MEMORY_SETTINGS_DEFAULTS,
  normalizeMemorySettings,
} from "#shared/settings/memory.ts"

export type { RenderingSettings } from "#shared/settings/rendering.ts"
export { RENDERING_SETTINGS_DEFAULTS, normalizeRenderingSettings } from "#shared/settings/rendering.ts"

export type { TelemetrySettings } from "#shared/settings/telemetry.ts"
export { TELEMETRY_DEFAULTS, normalizeTelemetrySettings } from "#shared/settings/telemetry.ts"

export type { TypographySettings } from "#shared/settings/typography.ts"
export { TYPOGRAPHY_DEFAULTS, normalizeTypographySettings } from "#shared/settings/typography.ts"

export type { UploadSettings } from "#shared/settings/uploads.ts"
export {
  normalizeUploadSettings,
  UPLOAD_DEFAULTS,
  UPLOAD_MAX_FILE_SIZE_MB_BOUND,
  UPLOAD_MAX_FILE_SIZE_MB_MAX,
  UPLOAD_MAX_FILE_SIZE_MB_MIN,
} from "#shared/settings/uploads.ts"
