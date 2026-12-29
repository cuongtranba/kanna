import { existsSync, rmSync, writeFileSync } from "node:fs"
import { basename, dirname, join } from "node:path"
import { afterEach, describe, expect, test } from "vite-plus/test"
import { defaultRunEnvironment } from "#shared/run-environments/settings.ts"
import { EventStore } from "#server/event-store.ts"
import { resolveChatCwd } from "#server/claude-session-config.ts"
import { createChatWorktrees } from "#server/run-scheduler/chat-worktrees.ts"
import { InMemoryStorageBackend } from "#server/test-helpers/in-memory-storage.ts"
import { git, makeTempRepo } from "#server/test-helpers/worktree-repo.ts"

const cleanups: (() => void)[] = []

afterEach(() => {
  for (const cleanup of cleanups.splice(0)) cleanup()
})

async function openProject(folderPolicy: "worktree" | "project" = "worktree") {
  const repo = makeTempRepo()
  cleanups.push(repo.cleanup, () => {
    rmSync(join(dirname(repo.dir), ".kanna-worktrees", basename(repo.dir)), { recursive: true, force: true })
  })
  const store = new EventStore("/virtual-chat-worktrees", new InMemoryStorageBackend())
  await store.initialize()
  const project = await store.openProject(repo.dir)
  const worktrees = createChatWorktrees(store, () => [{ ...defaultRunEnvironment("local"), folderPolicy }])
  return { repo, store, project, worktrees }
}

describe("chat worktrees", () => {
  test("a new chat works in its own checkout and is told which uncommitted files stay behind", async () => {
    const { repo, store, project, worktrees } = await openProject()
    writeFileSync(join(repo.dir, "draft.txt"), "not committed")
    const chat = await store.createChat(project.id)

    await worktrees.prepare(chat.id, "user")

    const folder = resolveChatCwd(store, chat.id) ?? ""
    expect(folder).not.toBe(repo.dir)
    expect(git(folder, "rev-parse", "HEAD")).toBe(git(repo.dir, "rev-parse", "HEAD"))
    expect(existsSync(join(repo.dir, "draft.txt"))).toBe(true)
    expect(store.getMessages(chat.id)).toMatchObject([
      { kind: "status", status: expect.stringContaining("1 uncommitted file stays in the project folder") },
    ])
  })

  test("a chat that already worked in the project folder is not moved out of it", async () => {
    const { repo, store, project, worktrees } = await openProject()
    const chat = await store.createChat(project.id)
    await store.recordTurnStarted(chat.id)
    await store.recordTurnFinished(chat.id)

    await worktrees.prepare(chat.id, "user")

    expect(resolveChatCwd(store, chat.id)).toBe(repo.dir)
  })

  test("chats keep the project folder when the environment is set to it", async () => {
    const { repo, store, project, worktrees } = await openProject("project")
    const chat = await store.createChat(project.id)

    await worktrees.prepare(chat.id, "user")

    expect(resolveChatCwd(store, chat.id)).toBe(repo.dir)
  })
})
