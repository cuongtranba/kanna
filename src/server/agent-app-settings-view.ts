import { NO_LIVE_MODELS, type AppSettingsSnapshot, type LiveModelCatalogs } from "#shared/types.ts"

export interface AgentAppSettingsView {
  claudeDriver: AppSettingsSnapshot["claudeDriver"]
  claudeCodeMode: AppSettingsSnapshot["claudeCodeMode"]
  claudeAutoCompactWindow: AppSettingsSnapshot["claudeAutoCompactWindow"]
  globalPromptAppend: AppSettingsSnapshot["globalPromptAppend"]
  customMcpServers: AppSettingsSnapshot["customMcpServers"]
  mcpSources: AppSettingsSnapshot["mcpSources"]
  customModels: AppSettingsSnapshot["customModels"]
  customProviders: AppSettingsSnapshot["customProviders"]
  runEnvironments: AppSettingsSnapshot["runEnvironments"]
  runQuotaPause: AppSettingsSnapshot["runQuotaPause"]
  providerDefaults: AppSettingsSnapshot["providerDefaults"]
  subagentRuntime: AppSettingsSnapshot["subagentRuntime"]
  liveModels: LiveModelCatalogs
}

export function buildAgentAppSettingsView(
  snapshot: AppSettingsSnapshot,
  liveModels: LiveModelCatalogs = NO_LIVE_MODELS,
): AgentAppSettingsView {
  return {
    claudeDriver: snapshot.claudeDriver,
    claudeCodeMode: snapshot.claudeCodeMode,
    claudeAutoCompactWindow: snapshot.claudeAutoCompactWindow,
    globalPromptAppend: snapshot.globalPromptAppend,
    customMcpServers: snapshot.customMcpServers,
    mcpSources: snapshot.mcpSources,
    customModels: snapshot.customModels,
    customProviders: snapshot.customProviders,
    runEnvironments: snapshot.runEnvironments,
    runQuotaPause: snapshot.runQuotaPause,
    providerDefaults: snapshot.providerDefaults,
    subagentRuntime: snapshot.subagentRuntime,
    liveModels,
  }
}

export function claudeCodeModeOf(settings: Partial<Pick<AgentAppSettingsView, "claudeCodeMode">>): boolean {
  return settings.claudeCodeMode !== false
}

export function claudeAutoCompactWindowOf(
  settings: Partial<Pick<AgentAppSettingsView, "claudeAutoCompactWindow">>,
): number | undefined {
  const window = settings.claudeAutoCompactWindow
  return typeof window === "number" ? window : undefined
}
