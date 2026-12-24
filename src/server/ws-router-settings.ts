import type {
  AppSettingsPatch,
  AppSettingsSnapshot,
  McpOAuthState,
  McpServerConfig,
  McpServerTestResult,
  LlmProviderSnapshot,
  LlmProviderValidationResult,
  OpenRouterModel,
  LiveModelCatalog,
  Subagent,
  SubagentValidationError,
} from "#shared/types.ts"
import type { ServerEnvelope } from "#shared/protocol.ts"
import type { AnalyticsReporter } from "#server/analytics.ts"
import { KeybindingsManager } from "#server/keybindings.ts"
import { ackResult, commandHandler } from "#server/ws-router-ack.ts"
import type { BeaconMintResult, BeaconUpdateResult } from "#shared/beacon-config.ts"
import { getBeaconPairingStore } from "#server/beacon-pairing-host.ts"
import type { BeaconRegistry } from "#server/beacon-registry.ts"
import { validateMcpServer } from "#server/mcp-validator.ts"
import { staticCodexModelCatalog } from "#server/codex-models.ts"
import { staticClaudeModelCatalog } from "#server/claude-models.ts"
import { testMcpServer } from "#server/mcp-server-test.ts"
import { testOAuthToken } from "#server/claude-oauth-probe.adapter.ts"
import { startMcpOAuth, completeMcpOAuth } from "#server/mcp-oauth.adapter.ts"
import type { McpOAuthCallbackCatcher } from "#server/mcp-oauth-callback.adapter.ts"
import type { McpOAuthCallbackOutcome } from "#server/mcp-oauth-callback-page.ts"
import { mcpOAuthCallbackPort } from "#shared/types.ts"
import { toError } from "#shared/errors.ts"
import { fetchGitHubReleases } from "#server/diff-store.ts"
import { log } from "#shared/log.ts"
import {
  searchSkills,
  installSkill,
  uninstallSkill,
  listInstalledSkills,
} from "#server/ws-router-skills.ts"
import { readPackageInventory as readHostPackageInventory } from "#server/package-inventory-io.adapter.ts"
import type { PackageInventorySnapshot } from "#shared/packages/types.ts"
import type { PackageUpdateManager } from "#server/package-update-manager.ts"
import type { AppSettingsManager } from "#server/app-settings.ts"

export { resolveMcpBearer as resolveMcpTestBearer } from "#server/mcp-bearer.ts"

export interface ResolvedLlmProvider {
  read(): Promise<LlmProviderSnapshot>
  write(value: Pick<LlmProviderSnapshot, "provider" | "apiKey" | "model" | "baseUrl">): Promise<LlmProviderSnapshot>
  validate(value: Pick<LlmProviderSnapshot, "provider" | "apiKey" | "model" | "baseUrl">): Promise<LlmProviderValidationResult>
}

export interface SettingsCommandDeps {
  keybindings: KeybindingsManager
  resolvedAppSettings: Pick<AppSettingsManager, "getSnapshot" | "write" | "writePatch" | "setCloudflareTunnel" | "setClaudeAuth" | "createSubagent" | "updateSubagent" | "deleteSubagent">
  resolvedAnalytics: Pick<AnalyticsReporter, "track">
  resolvedLlmProvider: ResolvedLlmProvider
  listOpenRouterModels: (() => Promise<OpenRouterModel[]>) | undefined
  listCodexModels?: () => Promise<LiveModelCatalog>
  listClaudeModels?: () => Promise<LiveModelCatalog>
  packageUpdateManager?: PackageUpdateManager
  beaconRegistry?: Pick<BeaconRegistry, "requestUpdate">
  authEnabled?: boolean
  mcpOAuthCallback?: Pick<McpOAuthCallbackCatcher, "arm">
  readPackageInventory?: () => Promise<PackageInventorySnapshot>
  skillLockPath?: string
  send: (envelope: ServerEnvelope) => void
}

const BEACONS_UNAVAILABLE = "Beacons are not available on this server."


export function isSubagentValidationError(
  value: Subagent | SubagentValidationError,
): value is SubagentValidationError {
  return "code" in value && "message" in value
}

type McpOAuthSettings = Pick<AppSettingsManager, "getSnapshot" | "writePatch">

async function persistingOAuthState<T>(
  settings: McpOAuthSettings,
  id: string,
  run: (persist: (oauth: McpOAuthState) => void) => Promise<T>,
): Promise<T> {
  const writes: Promise<AppSettingsSnapshot>[] = []
  try {
    return await run((oauth) => {
      writes.push(settings.writePatch({ customMcpServers: { setOAuthState: { id, oauth } } }))
    })
  } finally {
    await Promise.all(writes)
  }
}

function completeMcpOAuthFor(settings: McpOAuthSettings, entry: McpServerConfig, callbackUrl: string): Promise<McpServerTestResult> {
  return persistingOAuthState(settings, entry.id, (persist) => completeMcpOAuth(entry, callbackUrl, {
    persist,
    listTools: async (_serverUrl, accessToken) => {
      const r = await validateMcpServer(entry, { bearer: accessToken })
      return r.status === "ok" ? r.toolCount : 0
    },
  }))
}

function pendingOAuthOf(entry: McpServerConfig): McpOAuthState | undefined {
  return entry.transport === "stdio" ? undefined : entry.oauth
}

export async function catchMcpOAuthCallback(settings: McpOAuthSettings, callbackUrl: string): Promise<McpOAuthCallbackOutcome> {
  const state = new URL(callbackUrl).searchParams.get("state")
  const entry = settings.getSnapshot().customMcpServers.find((s) => state !== null && pendingOAuthOf(s)?.flow?.state === state)
  const oauth = entry ? pendingOAuthOf(entry) : undefined
  if (!entry || !oauth) return { kind: "expired" }
  try {
    const result = await completeMcpOAuthFor(settings, entry, callbackUrl)
    const after = settings.getSnapshot().customMcpServers.find((s) => s.id === entry.id)
    if ((after ? pendingOAuthOf(after)?.status : undefined) !== "authenticated") {
      return { kind: "failed", serverName: entry.name, message: result.status === "error" ? result.message : "sign-in did not finish" }
    }
    return result.status === "ok"
      ? { kind: "connected", serverName: entry.name, toolCount: result.toolCount }
      : { kind: "connected", serverName: entry.name, toolCount: null, warning: result.status === "error" ? result.message : undefined }
  } catch (err) {
    const message = toError(err).message
    await settings.writePatch({ customMcpServers: { setOAuthState: { id: entry.id, oauth: { ...oauth, status: "error", errorMessage: message, flow: undefined } } } })
    return { kind: "failed", serverName: entry.name, message }
  }
}

export async function runMcpAutoTest<TWriteResult>(
  id: string,
  appSettings: { getSnapshot(): AppSettingsSnapshot; writePatch(p: AppSettingsPatch): Promise<TWriteResult> },
): Promise<void> {
  try {
    const entry = appSettings.getSnapshot().customMcpServers.find((s) => s.id === id)
    if (!entry) return
    await testMcpServer(entry, appSettings)
  } catch (err) {
    log.warn("[kanna/ws-router] runMcpAutoTest failed", String(err))
  }
}

async function writeTrackingAnalytics<TResult>(
  nextEnabled: boolean | undefined,
  settings: Pick<AppSettingsManager, "getSnapshot">,
  analytics: Pick<AnalyticsReporter, "track">,
  write: () => Promise<TResult>,
): Promise<TResult> {
  const wasEnabled = settings.getSnapshot().analyticsEnabled
  if (nextEnabled === false && wasEnabled) analytics.track("analytics_disabled")
  const result = await write()
  if (nextEnabled === true && !wasEnabled) analytics.track("analytics_enabled")
  return result
}


export const handleSettingsCommand = commandHandler<SettingsCommandDeps>({
  "settings.readKeybindings": ({ keybindings, send }, command, id) => {
    send(ackResult(id, command, keybindings.getSnapshot()))
  },
  "settings.writeKeybindings": async ({ keybindings, send }, command, id) => {
    const snapshot = await keybindings.write(command.bindings)
    send(ackResult(id, command, snapshot))
  },
  "settings.readAppSettings": ({ resolvedAppSettings, send }, command, id) => {
    send(ackResult(id, command, resolvedAppSettings.getSnapshot()))
  },
  "settings.writeAppSettings": async ({ resolvedAppSettings, resolvedAnalytics, send }, command, id) => {
    const snapshot = await writeTrackingAnalytics(
      command.analyticsEnabled,
      resolvedAppSettings,
      resolvedAnalytics,
      () => resolvedAppSettings.write({ analyticsEnabled: command.analyticsEnabled }),
    )
    send(ackResult(id, command, snapshot))
  },
  "appSettings.setCloudflareTunnel": async ({ resolvedAppSettings, send }, command, id) => {
    await resolvedAppSettings.setCloudflareTunnel(command.patch)
    const snapshot = resolvedAppSettings.getSnapshot()
    send(ackResult(id, command, snapshot))
  },
  "appSettings.setClaudeAuth": async ({ resolvedAppSettings, send }, command, id) => {
    await resolvedAppSettings.setClaudeAuth(command.patch)
    const snapshot = resolvedAppSettings.getSnapshot()
    send(ackResult(id, command, snapshot))
  },
  "appSettings.testOAuthToken": async ({ send }, command, id) => {
    const result = await testOAuthToken(command.token, command.baseUrl)
    send(ackResult(id, command, result))
  },
  "settings.writeAppSettingsPatch": async ({ resolvedAppSettings, resolvedAnalytics, send }, command, id) => {
    const snapshot = await writeTrackingAnalytics(
      command.patch.analyticsEnabled,
      resolvedAppSettings,
      resolvedAnalytics,
      () => resolvedAppSettings.writePatch(command.patch),
    )
    send(ackResult(id, command, snapshot))

    const targetId = (() => {
      const ops = command.patch.customMcpServers
      if (!ops) return null
      if (ops.update) return ops.update.id
      if (ops.create) {
        const list = snapshot.customMcpServers
        if (list.length === 0) return null
        return list.reduce((latest, e) => (e.createdAt > latest.createdAt ? e : latest), list[0]!).id
      }
      return null
    })()
    if (targetId) {
      void runMcpAutoTest(targetId, resolvedAppSettings)
    }
  },
  "subagent.create": async ({ resolvedAppSettings, send }, command, id) => {
    const result = await resolvedAppSettings.createSubagent(command.input)
    send(ackResult(id, command, isSubagentValidationError(result)
      ? { ok: false, error: result }
      : { ok: true, subagent: result }))
  },
  "subagent.update": async ({ resolvedAppSettings, send }, command, id) => {
    const result = await resolvedAppSettings.updateSubagent(command.id, command.patch)
    send(ackResult(id, command, isSubagentValidationError(result)
      ? { ok: false, error: result }
      : { ok: true, subagent: result }))
  },
  "subagent.delete": async ({ resolvedAppSettings, send }, command, id) => {
    await resolvedAppSettings.deleteSubagent(command.id)
    send(ackResult(id, command, { ok: true }))
  },
  "settings.testMcpServer": async ({ resolvedAppSettings, send }, command, id) => {
    const snapshot = resolvedAppSettings.getSnapshot()
    const entry = snapshot.customMcpServers.find((s) => s.id === command.id)
    if (!entry) {
      send(ackResult(id, command, {
        ok: false,
        message: "MCP server not found",
        lastTest: { status: "error", testedAt: new Date().toISOString(), message: "not found" },
      }))
      return
    }
    const lastTest = await testMcpServer(entry, resolvedAppSettings)
    send(ackResult(id, command, {
      ok: lastTest.status === "ok",
      message: lastTest.status === "error" ? lastTest.message : undefined,
      lastTest,
    }))
  },
  "beacons.mintPairingCode": ({ authEnabled, send }, command, id) => {
    const minted: BeaconMintResult = authEnabled
      ? { ok: true, ...getBeaconPairingStore().mint() }
      : { ok: false, error: "Pairing a beacon requires a server password. Start Kanna with --password." }
    send(ackResult(id, command, minted))
  },
  "beacons.update": ({ beaconRegistry, send }, command, id) => {
    const requested: BeaconUpdateResult = beaconRegistry
      ? beaconRegistry.requestUpdate(command.beaconId)
      : { ok: false, error: BEACONS_UNAVAILABLE }
    send(ackResult(id, command, requested))
  },
  "settings.startMcpOAuth": async ({ resolvedAppSettings, mcpOAuthCallback, send }, command, id) => {
    const snapshot = resolvedAppSettings.getSnapshot()
    const entry = snapshot.customMcpServers.find((s) => s.id === command.id)
    if (!entry || entry.transport === "stdio") {
      send(ackResult(id, command, { ok: false, error: "not found or unsupported transport" }))
      return
    }
    try {
      const result = await persistingOAuthState(resolvedAppSettings, entry.id, (persist) => startMcpOAuth(entry, { persist }))
      send(ackResult(id, command, result.kind === "authorizationUrl"
        ? {
          ok: true,
          authorizationUrl: result.authorizationUrl,
          callbackListening: mcpOAuthCallback?.arm(mcpOAuthCallbackPort(entry.oauth?.preRegisteredClient)) ?? false,
        }
        : { ok: true, alreadyAuthenticated: true }))
    } catch (err) {
      send(ackResult(id, command, { ok: false, error: err instanceof Error ? err.message : "oauth start failed" }))
    }
  },
  "settings.completeMcpOAuth": async ({ resolvedAppSettings, send }, command, id) => {
    const snapshot = resolvedAppSettings.getSnapshot()
    const entry = snapshot.customMcpServers.find((s) => s.id === command.id)
    if (!entry || entry.transport === "stdio") {
      send(ackResult(id, command, { ok: false, error: "not found" }))
      return
    }
    try {
      const result = await completeMcpOAuthFor(resolvedAppSettings, entry, command.callbackUrl)
      send(ackResult(id, command, { ok: true, testResult: result }))
    } catch (err) {
      send(ackResult(id, command, { ok: false, error: err instanceof Error ? err.message : "oauth complete failed" }))
    }
  },
  "settings.readLlmProvider": async ({ resolvedLlmProvider, send }, command, id) => {
    send(ackResult(id, command, await resolvedLlmProvider.read()))
  },
  "settings.listOpenRouterModels": async ({ listOpenRouterModels, send }, command, id) => {
    const models = listOpenRouterModels ? await listOpenRouterModels() : []
    send(ackResult(id, command, models))
  },
  "settings.listCodexModels": async ({ listCodexModels, send }, command, id) => {
    send(ackResult(id, command, listCodexModels ? await listCodexModels() : staticCodexModelCatalog()))
  },
  "settings.listClaudeModels": async ({ listClaudeModels, send }, command, id) => {
    send(ackResult(id, command, listClaudeModels ? await listClaudeModels() : staticClaudeModelCatalog()))
  },
  "settings.getChangelog": async ({ send }, command, id) => {
    const releases = await fetchGitHubReleases("cuongtranba/kanna")
    send(ackResult(id, command, releases))
  },
  "settings.writeLlmProvider": async ({ resolvedLlmProvider, send }, command, id) => {
    const snapshot = await resolvedLlmProvider.write({
      provider: command.provider,
      apiKey: command.apiKey,
      model: command.model,
      baseUrl: command.baseUrl,
    })
    send(ackResult(id, command, snapshot))
  },
  "settings.validateLlmProvider": async ({ resolvedLlmProvider, send }, command, id) => {
    const result = await resolvedLlmProvider.validate({
      provider: command.provider,
      apiKey: command.apiKey,
      model: command.model,
      baseUrl: command.baseUrl,
    })
    send(ackResult(id, command, result))
  },
  "skills.search": async ({ send }, command, id) => {
    const snapshot = await searchSkills(command.query, command.limit)
    send(ackResult(id, command, snapshot))
  },
  "skills.install": async ({ send }, command, id) => {
    const result = await installSkill(command.source, command.skillId)
    send(ackResult(id, command, result))
  },
  "skills.uninstall": async ({ send }, command, id) => {
    const result = await uninstallSkill(command.skillId)
    send(ackResult(id, command, result))
  },
  "skills.listInstalled": async ({ skillLockPath, send }, command, id) => {
    const result = await listInstalledSkills(skillLockPath)
    send(ackResult(id, command, result))
  },
  "packages.listInstalled": async ({ readPackageInventory = readHostPackageInventory, send }, command, id) => {
    const result = await readPackageInventory()
    send(ackResult(id, command, result))
  },
  "packages.checkUpdates": async ({ packageUpdateManager, send }, command, id) => {
    const result = await packageUpdateManager?.checkUpdates({ force: true }) ?? null
    send(ackResult(id, command, result))
  },
  "packages.update": async ({ packageUpdateManager, send }, command, id) => {
    const results = await packageUpdateManager?.applyUpdates([command.id]) ?? []
    send(ackResult(id, command, results))
    void packageUpdateManager?.checkUpdates({ force: true })
  },
  "packages.updateAll": async ({ packageUpdateManager, send }, command, id) => {
    const results = await packageUpdateManager?.applyUpdates(command.ids) ?? []
    send(ackResult(id, command, results))
    void packageUpdateManager?.checkUpdates({ force: true })
  },
})
