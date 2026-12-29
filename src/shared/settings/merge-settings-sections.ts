import type { AppSettingsPatch, AppSettingsSnapshot } from "#shared/types.ts"

export type SettingsSections = Pick<
  AppSettingsSnapshot,
  | "terminal"
  | "panes"
  | "editor"
  | "typography"
  | "providerDefaults"
  | "cloudflareTunnel"
  | "push"
  | "telemetry"
  | "auth"
  | "claudeAuth"
  | "uploads"
  | "plugins"
  | "remoteMcp"
  | "rendering"
  | "memory"
  | "claudeDriver"
  | "globalPromptAppend"
  | "shareDefaultTtlHours"
  | "peerMessagesInbound"
  | "subagentRuntime"
  | "packageUpdates"
  | "runQuotaPause"
>

export function mergeSettingsSections(current: SettingsSections, patch: AppSettingsPatch): SettingsSections {
  const providers = current.providerDefaults
  const providerPatch = patch.providerDefaults
  return {
    terminal: { ...current.terminal, ...patch.terminal },
    panes: { ...current.panes, ...patch.panes },
    editor: { ...current.editor, ...patch.editor },
    typography: { ...current.typography, ...patch.typography },
    providerDefaults: {
      claude: {
        ...providers.claude,
        ...providerPatch?.claude,
        modelOptions: { ...providers.claude.modelOptions, ...providerPatch?.claude?.modelOptions },
      },
      codex: {
        ...providers.codex,
        ...providerPatch?.codex,
        modelOptions: { ...providers.codex.modelOptions, ...providerPatch?.codex?.modelOptions },
      },
      antigravity: {
        ...providers.antigravity,
        ...providerPatch?.antigravity,
        modelOptions: { ...providers.antigravity.modelOptions, ...providerPatch?.antigravity?.modelOptions },
      },
      openrouter: { ...providers.openrouter, ...providerPatch?.openrouter, modelOptions: {} },
      custom: { ...providers.custom, ...providerPatch?.custom, modelOptions: {} },
    },
    cloudflareTunnel: { ...current.cloudflareTunnel, ...patch.cloudflareTunnel },
    push: { ...current.push, ...patch.push },
    telemetry: { ...current.telemetry, ...patch.telemetry },
    auth: { ...current.auth, ...patch.auth },
    claudeAuth: {
      tokens: patch.claudeAuth?.tokens ?? current.claudeAuth.tokens,
      concurrencyDefault: patch.claudeAuth?.concurrencyDefault ?? current.claudeAuth.concurrencyDefault,
    },
    uploads: { ...current.uploads, ...patch.uploads },
    plugins: { ...current.plugins, ...patch.plugins },
    remoteMcp: { ...current.remoteMcp, ...patch.remoteMcp },
    rendering: { ...current.rendering, ...patch.rendering },
    memory: { ...current.memory, ...patch.memory },
    claudeDriver: { lifecycle: { ...current.claudeDriver.lifecycle, ...patch.claudeDriver?.lifecycle } },
    globalPromptAppend: patch.globalPromptAppend ?? current.globalPromptAppend,
    shareDefaultTtlHours: patch.shareDefaultTtlHours ?? current.shareDefaultTtlHours,
    peerMessagesInbound: patch.peerMessagesInbound ?? current.peerMessagesInbound,
    subagentRuntime: {
      runTimeoutMs: patch.subagentRuntime?.runTimeoutMs ?? current.subagentRuntime.runTimeoutMs,
      defaultLoopSubagentId: patch.subagentRuntime?.defaultLoopSubagentId !== undefined
        ? patch.subagentRuntime.defaultLoopSubagentId
        : current.subagentRuntime.defaultLoopSubagentId,
    },
    packageUpdates: { ...current.packageUpdates, ...patch.packageUpdates },
    runQuotaPause: { ...current.runQuotaPause, ...patch.runQuotaPause },
  }
}

export function mergeAppSettingsPatch(
  snapshot: AppSettingsSnapshot,
  patch: AppSettingsPatch,
): AppSettingsSnapshot {
  return {
    ...snapshot,
    ...patch,
    ...mergeSettingsSections(snapshot, patch),
    subagents: snapshot.subagents,
    customMcpServers: snapshot.customMcpServers,
    customBeacons: snapshot.customBeacons,
    customModels: snapshot.customModels,
    mcpSources: snapshot.mcpSources,
    customProviders: snapshot.customProviders,
    runEnvironments: snapshot.runEnvironments,
    textSnippets: snapshot.textSnippets,
    installedPlugins: snapshot.installedPlugins,
  }
}
