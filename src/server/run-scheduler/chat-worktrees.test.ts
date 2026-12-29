import { existsSync, mkdirSync, rmSync, writeFileSync } from "node:fs"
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

async function openProject(folderPolicy: "worktree" | "project" = "worktree", subfolder = "") {
  const repo = makeTempRepo()
  mkdirSync(join(repo.dir, "committed"))
  writeFileSync(join(repo.dir, "committed", "app.txt"), "app")
  git(repo.dir, "add", ".")
  git(repo.dir, "commit", "-q", "-m", "add app")
  mkdirSync(join(repo.dir, subfolder), { recursive: true })
  cleanups.push(repo.cleanup, () => {
    rmSync(join(dirname(repo.dir), ".kanna-worktrees", basename(repo.dir)), { recursive: true, force: true })
  })
  const store = new EventStore("/virtual-chat-worktrees", new InMemoryStorageBackend())
  await store.initialize()
  const project = await store.openProject(join(repo.dir, subfolder))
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

  test("a project in a subfolder that is not committed yet keeps its folder, since a new checkout would not have it", async () => {
    const committed = await openProject("worktree", "committed")
    const chat = await committed.store.createChat(committed.project.id)
    await committed.worktrees.prepare(chat.id, "user")
    const folder = resolveChatCwd(committed.store, chat.id) ?? ""
    expect(folder).not.toBe(committed.project.localPath)
    expect(existsSync(join(folder, "app.txt"))).toBe(true)

    const fresh = await openProject("worktree", "not-committed")
    const other = await fresh.store.createChat(fresh.project.id)
    await fresh.worktrees.prepare(other.id, "user")
    expect(resolveChatCwd(fresh.store, other.id)).toBe(fresh.project.localPath)
  })

  test("chats keep the project folder when the environment is set to it", async () => {
    const { repo, store, project, worktrees } = await openProject("project")
    const chat = await store.createChat(project.id)

    await worktrees.prepare(chat.id, "user")

    expect(resolveChatCwd(store, chat.id)).toBe(repo.dir)
  })
})
