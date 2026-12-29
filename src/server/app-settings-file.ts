import type { ClaudeSessionSettingsFile } from "#server/app-settings-claude-session.ts"
import { isRecord } from "#shared/errors.ts"
import type { JsonArray, JsonObject } from "#shared/json.ts"
import type { RawProviderDefaults } from "#shared/settings/provider-defaults.ts"

export interface AppSettingsFile extends ClaudeSessionSettingsFile {
  analyticsEnabled?: boolean
  analyticsUserId?: string
  theme?: string
  typography?: { scale?: string }
  chatSoundPreference?: string
  chatSoundId?: string
  terminal?: {
    scrollbackLines?: number
    minColumnWidth?: number
  }
  panes?: {
    tabMinWidth?: number
  }
  editor?: {
    preset?: string
    commandTemplate?: string
  }
  defaultProvider?: string
  providerDefaults?: RawProviderDefaults
  cloudflareTunnel?: JsonObject
  push?: JsonObject
  telemetry?: JsonObject
  auth?: JsonObject
  claudeAuth?: JsonObject
  uploads?: JsonObject
  subagents?: JsonArray
  customMcpServers?: JsonArray
  customBeacons?: JsonArray
  customModels?: JsonArray
  mcpSources?: JsonArray
  customProviders?: JsonArray
  runEnvironments?: JsonArray
  runQuotaPause?: JsonObject
  seededBuiltinModels?: JsonArray
  textSnippets?: JsonArray
  claudeDriver?: JsonObject
  globalPromptAppend?: string
  shareDefaultTtlHours?: number
  peerMessagesInbound?: string
  subagentRuntime?: {
    runTimeoutMs?: number
    defaultLoopSubagentId?: string | null
  }
  packageUpdates?: JsonObject
  plugins?: JsonObject
  installedPlugins?: JsonArray
  remoteMcp?: JsonObject
  rendering?: JsonObject
  memory?: JsonObject
}

export function isAppSettingsFile<T>(value: T): value is T & AppSettingsFile {
  return isRecord(value)
}
