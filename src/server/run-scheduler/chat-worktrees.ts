import { join } from "node:path"
import { errorMessage } from "#shared/errors.ts"
import { log } from "#shared/log.ts"
import type { RunOrigin } from "#shared/run-environments/run-origin.ts"
import type { RunEnvironmentPublic } from "#shared/run-environments/settings.ts"
import { timestamped } from "#shared/transcript-entry.ts"
import { cardWorktreeDir } from "#server/board-start-work.ts"
import { chatEnvironment } from "#server/run-scheduler/chat-runs.ts"
import type { ChatRecord } from "#server/events.ts"
import type { EventStore } from "#server/event-store.ts"
import { addWorktree, branchHasFolder, isDirty, listWorktrees, readCheckout, resolveDefaultWorktreePath } from "#server/worktree-store.adapter.ts"

export interface ChatWorktrees {
  prepare(chatId: string, origin: RunOrigin): Promise<void>
}

const SHARES_PROJECT_FOLDER: ReadonlySet<RunOrigin> = new Set(["cron", "webhook"])

function hasRunBefore(chat: ChatRecord): boolean {
  return chat.hasMessages === true
    || chat.lastTurnOutcome !== null
    || chat.pendingForkSessionToken != null
    || chat.importedSessionId !== undefined
    || Object.values(chat.sessionTokensByProvider).some((token) => token != null)
}

function openingNotice(branch: string, path: string, leftBehind: number): string {
  const opening = `This chat works in its own worktree on branch ${branch}, at ${path}.`
  if (leftBehind === 0) return opening
  const files = leftBehind === 1 ? "1 uncommitted file stays" : `${leftBehind} uncommitted files stay`
  return `${opening} ${files} in the project folder and cannot be seen from here.`
}

export function createChatWorktrees(
  store: Pick<EventStore, "getChat" | "getProject" | "attachChatProjects" | "appendMessage">,
  environments: () => readonly RunEnvironmentPublic[],
): ChatWorktrees {
  const opening = new Map<string, Promise<void>>()

  async function open(chatId: string, projectId: string, projectPath: string): Promise<void> {
    const checkout = await readCheckout(projectPath)
    if (!checkout || !(await branchHasFolder(checkout.root, "HEAD", checkout.subfolder))) return
    const branch = `kanna/chat-${chatId.slice(0, 8)}`
    const taken = new Set((await listWorktrees(checkout.root)).map((worktree) => worktree.path))
    const path = resolveDefaultWorktreePath(checkout.root, cardWorktreeDir(checkout.root), branch, taken)
    const { fileCount } = await isDirty(checkout.root)
    const worktree = await addWorktree(checkout.root, { kind: "new-branch", branch, path })
    await store.attachChatProjects(chatId, [
      { projectId, worktreePath: join(worktree.path, checkout.subfolder), role: "primary" },
    ])
    await store.appendMessage(chatId, timestamped({
      kind: "status",
      status: openingNotice(branch, worktree.path, fileCount),
      persistent: true,
      tone: "info",
    }))
  }

  return {
    async prepare(chatId, origin) {
      const running = opening.get(chatId)
      if (running) return running
      const chat = store.getChat(chatId)
      const project = chat && store.getProject(chat.projectId)
      if (!chat || !project) return
      if (SHARES_PROJECT_FOLDER.has(origin) || hasRunBefore(chat) || (chat.stackBindings?.length ?? 0) > 0) return
      const environment = chatEnvironment(chat, environments())
      if (environment.kind === "cloud" || environment.folderPolicy !== "worktree") return
      const work = open(chatId, project.id, project.localPath)
        .catch((error: Error) => {
          log.warn("[kanna/runs] opening a worktree failed, using the project folder", { chatId, error: errorMessage(error) })
        })
        .finally(() => { opening.delete(chatId) })
      opening.set(chatId, work)
      await work
    },
  }
}
