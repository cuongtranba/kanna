import type { AppSettingsSnapshot } from "../shared/types"

export interface AgentAppSettingsView {
  claudeDriver: AppSettingsSnapshot["claudeDriver"]
  claudeCodeMode: AppSettingsSnapshot["claudeCodeMode"]
  claudeAutoCompactWindow: AppSettingsSnapshot["claudeAutoCompactWindow"]
  globalPromptAppend: AppSettingsSnapshot["globalPromptAppend"]
  customMcpServers: AppSettingsSnapshot["customMcpServers"]
  mcpSources: AppSettingsSnapshot["mcpSources"]
  customModels: AppSettingsSnapshot["customModels"]
  customProviders: AppSettingsSnapshot["customProviders"]
  providerDefaults: AppSettingsSnapshot["providerDefaults"]
  subagentRuntime: AppSettingsSnapshot["subagentRuntime"]
}

export function buildAgentAppSettingsView(snapshot: AppSettingsSnapshot): AgentAppSettingsView {
  return {
    claudeDriver: snapshot.claudeDriver,
    claudeCodeMode: snapshot.claudeCodeMode,
    claudeAutoCompactWindow: snapshot.claudeAutoCompactWindow,
    globalPromptAppend: snapshot.globalPromptAppend,
    customMcpServers: snapshot.customMcpServers,
    mcpSources: snapshot.mcpSources,
    customModels: snapshot.customModels,
    customProviders: snapshot.customProviders,
    providerDefaults: snapshot.providerDefaults,
    subagentRuntime: snapshot.subagentRuntime,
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
