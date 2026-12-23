import type { AppSettingsPatch, McpServerConfig } from "#shared/types.ts"
import { ensureFreshMcpToken, storedMcpOAuth } from "#server/mcp-oauth.adapter.ts"

export async function resolveMcpBearer<TWriteResult>(
  entry: McpServerConfig,
  appSettings: {
    getSnapshot(): { customMcpServers: readonly McpServerConfig[] }
    writePatch(p: AppSettingsPatch): Promise<TWriteResult>
  },
): Promise<string | undefined> {
  if (entry.transport === "stdio" || entry.oauth?.status !== "authenticated") return undefined
  try {
    return await ensureFreshMcpToken(entry, {
      readCurrent: () => storedMcpOAuth(appSettings.getSnapshot().customMcpServers, entry.id),
      persist: async (oauth) => {
        await appSettings.writePatch({ customMcpServers: { setOAuthState: { id: entry.id, oauth } } })
      },
    })
  } catch {
    return undefined
  }
}
