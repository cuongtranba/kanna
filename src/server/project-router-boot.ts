import { LOG_PREFIX } from "#shared/branding.ts"
import { onRejected } from "#shared/errors.ts"
import { log } from "#shared/log.ts"
import type { EventStore } from "#server/event-store.ts"
import type { OAuthTokenPool } from "#server/oauth-pool/oauth-token-pool.ts"
import { realFolderPath } from "#server/project-paths-io.adapter.ts"
import { createProjectRouter, type ProjectHistory, type ProjectRouter } from "#server/project-router.ts"
import { getQuickResponseWorkspace, QuickResponseAdapter } from "#server/quick-response.ts"

export function startProjectRouter(store: EventStore, oauthPool: OAuthTokenPool): ProjectRouter {
  const quickResponse = new QuickResponseAdapter({ oauthPool })
  const history: ProjectHistory = {
    listProjects: () => store.listProjects(),
    listSessions: () => [...store.state.chatsById.values()].filter((chat) => !chat.deletedAt && !chat.archivedAt),
    readOpeningPrompt: (chatId) => store.readOpeningPrompt(chatId),
    folderExists: (localPath) => realFolderPath(localPath) !== null,
  }
  const router = createProjectRouter(history, (args) => quickResponse.generateStructured({ ...args, cwd: getQuickResponseWorkspace() }))
  router.refresh().catch(onRejected((error) => log.warn(LOG_PREFIX, "project index failed to build", error.message)))
  return router
}
