import type {
  AppSettingsPatch,
  AppSettingsSnapshot,
  McpOAuthState,
  McpServerConfig,
  McpServerTestResult,
  LlmProviderSnapshot,
  LlmProviderValidationResult,
  OpenRouterModel,
  CodexModelCatalog,
  Subagent,
  SubagentValidationError,
} from "#shared/types.ts"
import type { ClientCommand, ServerEnvelope } from "#shared/protocol.ts"
import type { AnalyticsReporter } from "#server/analytics.ts"
import { KeybindingsManager } from "#server/keybindings.ts"
import { ackResult } from "#server/ws-router-ack.ts"
import type { BeaconMintResult, BeaconUpdateResult } from "#shared/beacon-config.ts"
import { getBeaconPairingStore } from "#server/beacon-pairing-host.ts"
import type { BeaconRegistry } from "#server/beacon-registry.ts"
import { validateMcpServer } from "#server/mcp-validator.ts"
import { staticCodexModelCatalog } from "#server/codex-models.ts"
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
  listCodexModels?: () => Promise<CodexModelCatalog>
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


export async function handleSettingsCommand(
  deps: SettingsCommandDeps,
  command: ClientCommand,
  id: string,
): Promise<boolean> {
  const { keybindings, resolvedAppSettings, resolvedAnalytics, resolvedLlmProvider, listOpenRouterModels, listCodexModels, packageUpdateManager, beaconRegistry, authEnabled, mcpOAuthCallback, readPackageInventory = readHostPackageInventory, skillLockPath, send } = deps

  switch (command.type) {
    case "settings.readKeybindings": {
      send(ackResult(id, command, keybindings.getSnapshot()))
      return true
    }
    case "settings.writeKeybindings": {
      const snapshot = await keybindings.write(command.bindings)
      send(ackResult(id, command, snapshot))
      return true
    }
    case "settings.readAppSettings": {
      send(ackResult(id, command, resolvedAppSettings.getSnapshot()))
      return true
    }
    case "settings.writeAppSettings": {
      const snapshot = await writeTrackingAnalytics(
        command.analyticsEnabled,
        resolvedAppSettings,
        resolvedAnalytics,
        () => resolvedAppSettings.write({ analyticsEnabled: command.analyticsEnabled }),
      )
      send(ackResult(id, command, snapshot))
      return true
    }
    case "appSettings.setCloudflareTunnel": {
      await resolvedAppSettings.setCloudflareTunnel(command.patch)
      const snapshot = resolvedAppSettings.getSnapshot()
      send(ackResult(id, command, snapshot))
      return true
    }
    case "appSettings.setClaudeAuth": {
      await resolvedAppSettings.setClaudeAuth(command.patch)
      const snapshot = resolvedAppSettings.getSnapshot()
      send(ackResult(id, command, snapshot))
      return true
    }
    case "appSettings.testOAuthToken": {
      const result = await testOAuthToken(command.token, command.baseUrl)
      send(ackResult(id, command, result))
      return true
    }
    case "settings.writeAppSettingsPatch": {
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

      return true
    }
    case "subagent.create": {
      const result = await resolvedAppSettings.createSubagent(command.input)
      send(ackResult(id, command, isSubagentValidationError(result)
        ? { ok: false, error: result }
        : { ok: true, subagent: result }))
      return true
    }
    case "subagent.update": {
      const result = await resolvedAppSettings.updateSubagent(command.id, command.patch)
      send(ackResult(id, command, isSubagentValidationError(result)
        ? { ok: false, error: result }
        : { ok: true, subagent: result }))
      return true
    }
    case "subagent.delete": {
      await resolvedAppSettings.deleteSubagent(command.id)
      send(ackResult(id, command, { ok: true }))
      return true
    }
    case "settings.testMcpServer": {
      const snapshot = resolvedAppSettings.getSnapshot()
      const entry = snapshot.customMcpServers.find((s) => s.id === command.id)
      if (!entry) {
        send(ackResult(id, command, {
          ok: false,
          message: "MCP server not found",
          lastTest: { status: "error", testedAt: new Date().toISOString(), message: "not found" },
        }))
        return true
      }
      const lastTest = await testMcpServer(entry, resolvedAppSettings)
      send(ackResult(id, command, {
        ok: lastTest.status === "ok",
        message: lastTest.status === "error" ? lastTest.message : undefined,
        lastTest,
      }))
      return true
    }
    case "beacons.mintPairingCode": {
      const minted: BeaconMintResult = authEnabled
        ? { ok: true, ...getBeaconPairingStore().mint() }
        : { ok: false, error: "Pairing a beacon requires a server password. Start Kanna with --password." }
      send(ackResult(id, command, minted))
      return true
    }
    case "beacons.update": {
      const requested: BeaconUpdateResult = beaconRegistry
        ? beaconRegistry.requestUpdate(command.beaconId)
        : { ok: false, error: BEACONS_UNAVAILABLE }
      send(ackResult(id, command, requested))
      return true
    }
    case "settings.startMcpOAuth": {
      const snapshot = resolvedAppSettings.getSnapshot()
      const entry = snapshot.customMcpServers.find((s) => s.id === command.id)
      if (!entry || entry.transport === "stdio") {
        send(ackResult(id, command, { ok: false, error: "not found or unsupported transport" }))
        return true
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
      return true
    }
    case "settings.completeMcpOAuth": {
      const snapshot = resolvedAppSettings.getSnapshot()
      const entry = snapshot.customMcpServers.find((s) => s.id === command.id)
      if (!entry || entry.transport === "stdio") {
        send(ackResult(id, command, { ok: false, error: "not found" }))
        return true
      }
      try {
        const result = await completeMcpOAuthFor(resolvedAppSettings, entry, command.callbackUrl)
        send(ackResult(id, command, { ok: true, testResult: result }))
      } catch (err) {
        send(ackResult(id, command, { ok: false, error: err instanceof Error ? err.message : "oauth complete failed" }))
      }
      return true
    }
    case "settings.readLlmProvider": {
      send(ackResult(id, command, await resolvedLlmProvider.read()))
      return true
    }
    case "settings.listOpenRouterModels": {
      const models = listOpenRouterModels ? await listOpenRouterModels() : []
      send(ackResult(id, command, models))
      return true
    }
    case "settings.listCodexModels": {
      send(ackResult(id, command, listCodexModels ? await listCodexModels() : staticCodexModelCatalog()))
      return true
    }
    case "settings.getChangelog": {
      const releases = await fetchGitHubReleases("cuongtranba/kanna")
      send(ackResult(id, command, releases))
      return true
    }
    case "settings.writeLlmProvider": {
      const snapshot = await resolvedLlmProvider.write({
        provider: command.provider,
        apiKey: command.apiKey,
        model: command.model,
        baseUrl: command.baseUrl,
      })
      send(ackResult(id, command, snapshot))
      return true
    }
    case "settings.validateLlmProvider": {
      const result = await resolvedLlmProvider.validate({
        provider: command.provider,
        apiKey: command.apiKey,
        model: command.model,
        baseUrl: command.baseUrl,
      })
      send(ackResult(id, command, result))
      return true
    }
    case "skills.search": {
      const snapshot = await searchSkills(command.query, command.limit)
      send(ackResult(id, command, snapshot))
      return true
    }
    case "skills.install": {
      const result = await installSkill(command.source, command.skillId)
      send(ackResult(id, command, result))
      return true
    }
    case "skills.uninstall": {
      const result = await uninstallSkill(command.skillId)
      send(ackResult(id, command, result))
      return true
    }
    case "skills.listInstalled": {
      const result = await listInstalledSkills(skillLockPath)
      send(ackResult(id, command, result))
      return true
    }
    case "packages.listInstalled": {
      const result = await readPackageInventory()
      send(ackResult(id, command, result))
      return true
    }
    case "packages.checkUpdates": {
      const result = await packageUpdateManager?.checkUpdates({ force: true }) ?? null
      send(ackResult(id, command, result))
      return true
    }
    case "packages.update": {
      const results = await packageUpdateManager?.applyUpdates([command.id]) ?? []
      send(ackResult(id, command, results))
      void packageUpdateManager?.checkUpdates({ force: true })
      return true
    }
    case "packages.updateAll": {
      const results = await packageUpdateManager?.applyUpdates(command.ids) ?? []
      send(ackResult(id, command, results))
      void packageUpdateManager?.checkUpdates({ force: true })
      return true
    }
    default:
      return false
  }
}
