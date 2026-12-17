import type { AppSettingsPatch, AppSettingsSnapshot } from "#shared/types.ts"
import type { ChatPermissionPolicy } from "#shared/permission-policy.ts"
import { resolveChatCwd, type ChatCwdStore } from "#server/claude-session-config.ts"
import { resolveMcpBearer } from "#server/mcp-bearer.ts"
import { datasetFileReader } from "#server/genui/dataset-file.adapter.ts"
import { GenUIDatasetService } from "#server/genui/dataset-service.ts"
import { createMcpDataClient } from "#server/genui/mcp-data-client.adapter.ts"

export function createGenUIDatasetService<TWriteResult>(
  store: ChatCwdStore,
  appSettings: { getSnapshot(): AppSettingsSnapshot; writePatch(patch: AppSettingsPatch): Promise<TWriteResult> },
  resolveChatPolicy: (chatId: string) => ChatPermissionPolicy,
): GenUIDatasetService {
  return new GenUIDatasetService({
    files: datasetFileReader,
    mcp: createMcpDataClient((server) => resolveMcpBearer(server, appSettings)),
    scopeOf: (chatId) => {
      const cwd = resolveChatCwd(store, chatId)
      return cwd ? { cwd, policy: resolveChatPolicy(chatId) } : null
    },
    mcpServers: () => appSettings.getSnapshot().customMcpServers,
  })
}
