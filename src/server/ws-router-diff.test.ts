import { describe, expect, test, vi } from "vite-plus/test"
import type { DiffCommandDeps, DiffStoreDep } from "#server/ws-router-diff.ts"
import { handleDiffCommand } from "#server/ws-router-diff.ts"
import type { ClientCommand } from "#shared/protocol.ts"


function makeStore(overrides: Partial<DiffStoreDep> = {}): DiffStoreDep {
  return {
    refreshSnapshot: vi.fn(async () => false),
    initializeGit: vi.fn(async () => ({ ok: true as const, branchName: "main", snapshotChanged: false })),
    getGitHubPublishInfo: vi.fn(async () => ({
      ghInstalled: false,
      authenticated: false,
      activeAccountLogin: undefined,
      owners: [],
      suggestedRepoName: "my-repo",
    })),
    checkGitHubRepoAvailability: vi.fn(async () => ({ available: true, message: "" })),
    publishToGitHub: vi.fn(async () => ({ ok: false, title: "", message: "", snapshotChanged: false })),
    listBranches: vi.fn(async () => ({ recent: [], local: [], remote: [], pullRequests: [], pullRequestsStatus: "unavailable" as const })),
    previewMergeBranch: vi.fn(async () => ({
      currentBranchName: "main",
      targetBranchName: "feat",
      targetDisplayName: "feat",
      status: "mergeable" as const,
      commitCount: 1,
      hasConflicts: false,
      message: "",
    })),
    mergeBranch: vi.fn(async () => ({ ok: true as const, title: "", message: "", snapshotChanged: false })),
    checkoutBranch: vi.fn(async () => ({ ok: true as const, branchName: "main", snapshotChanged: false })),
    syncBranch: vi.fn(async () => ({ ok: true as const, action: "fetch" as const, branchName: "main", snapshotChanged: false })),
    createBranch: vi.fn(async () => ({ ok: true as const, branchName: "new-branch", snapshotChanged: false })),
    generateCommitMessage: vi.fn(async () => ({ subject: "Update", body: "", usedFallback: false, failureMessage: null })),
    commitFiles: vi.fn(async () => ({ ok: true as const, mode: "commit_only" as const, branchName: "main", pushed: false, snapshotChanged: false })),
    discardFile: vi.fn(async () => ({ snapshotChanged: false })),
    ignoreFile: vi.fn(async () => ({ snapshotChanged: false })),
    ...overrides,
  }
}

function makeDeps(storeOverrides?: Partial<DiffStoreDep>): DiffCommandDeps & { sent: unknown[]; broadcastCount: number } {
  const sent: unknown[] = []
  let broadcastCount = 0
  return {
    resolvedDiffStore: makeStore(storeOverrides),
    resolveChatRepoPath: (chatId: string) => `/tmp/${chatId}`,
    send: (envelope) => { sent.push(envelope) },
    broadcastSnapshots: () => { broadcastCount++ },
    sent,
    get broadcastCount() { return broadcastCount },
  }
}


describe("handleDiffCommand", () => {
  test("returns false for a non-diff command", async () => {
    const deps = makeDeps()
    const handled = await handleDiffCommand(deps, { type: "settings.readAppSettings" } as unknown as ClientCommand, "r0")
    expect(handled).toBe(false)
    expect(deps.sent).toHaveLength(0)
  })


  test("chat.refreshDiffs — acks and does NOT broadcast when unchanged", async () => {
    const deps = makeDeps({ refreshSnapshot: vi.fn(async () => false) })
    const handled = await handleDiffCommand(deps, { type: "chat.refreshDiffs", chatId: "c1" }, "r1")
    expect(handled).toBe(true)
    expect(deps.sent).toHaveLength(1)
    expect((deps.sent[0] as { type: string }).type).toBe("ack")
    expect(deps.broadcastCount).toBe(0)
  })

  test("chat.refreshDiffs — broadcasts when snapshot changed", async () => {
    const deps = makeDeps({ refreshSnapshot: vi.fn(async () => true) })
    await handleDiffCommand(deps, { type: "chat.refreshDiffs", chatId: "c1" }, "r2")
    expect(deps.broadcastCount).toBe(1)
  })


  test("chat.initGit — acks with result", async () => {
    const deps = makeDeps()
    const handled = await handleDiffCommand(deps, { type: "chat.initGit", chatId: "c1" }, "r3")
    expect(handled).toBe(true)
    const ack = deps.sent[0] as { result: { ok: boolean } }
    expect(ack.result.ok).toBe(true)
  })

  test("chat.initGit — broadcasts when snapshotChanged", async () => {
    const deps = makeDeps({ initializeGit: vi.fn(async () => ({ ok: true as const, branchName: "main", snapshotChanged: true })) })
    await handleDiffCommand(deps, { type: "chat.initGit", chatId: "c1" }, "r4")
    expect(deps.broadcastCount).toBe(1)
  })


  test("chat.getGitHubPublishInfo — acks and never broadcasts", async () => {
    const deps = makeDeps()
    const handled = await handleDiffCommand(deps, { type: "chat.getGitHubPublishInfo", chatId: "c1" }, "r5")
    expect(handled).toBe(true)
    expect(deps.broadcastCount).toBe(0)
  })


  test("chat.checkGitHubRepoAvailability — acks without project lookup", async () => {
    const deps = {
      ...makeDeps(),
      resolveChatRepoPath: () => { throw new Error("the availability check must not look up a project") },
    }
    const handled = await handleDiffCommand(
      deps,
      { type: "chat.checkGitHubRepoAvailability", chatId: "c1", owner: "my-org", name: "my-repo" },
      "r6",
    )
    expect(handled).toBe(true)
    expect(deps.sent).toMatchObject([{ type: "ack", id: "r6", result: { available: true } }])
  })


  test("chat.commitDiffs — broadcasts when snapshot changed", async () => {
    const deps = makeDeps({
      commitFiles: vi.fn(async () => ({ ok: true as const, mode: "commit_only" as const, branchName: "main", pushed: false, snapshotChanged: true })),
    })
    await handleDiffCommand(
      deps,
      { type: "chat.commitDiffs", chatId: "c1", paths: ["src/foo.ts"], summary: "Fix", description: "", mode: "commit_only" },
      "r7",
    )
    expect(deps.broadcastCount).toBe(1)
  })


  test("chat.discardDiffFile — does not broadcast when snapshotChanged is false", async () => {
    const deps = makeDeps({ discardFile: vi.fn(async () => ({ snapshotChanged: false })) })
    const handled = await handleDiffCommand(deps, { type: "chat.discardDiffFile", chatId: "c1", path: "src/foo.ts" }, "r8")
    expect(handled).toBe(true)
    expect(deps.broadcastCount).toBe(0)
  })

  test("chat.discardDiffFile — discards the file in the chat's repo, acks and broadcasts when snapshotChanged is true", async () => {
    const discarded: Array<{ projectPath: string; path: string }> = []
    const deps = makeDeps({
      discardFile: async (args) => {
        discarded.push(args)
        return { snapshotChanged: true }
      },
    })
    await handleDiffCommand(deps, { type: "chat.discardDiffFile", chatId: "c1", path: "src/foo.ts" }, "r8b")
    expect(discarded).toEqual([{ projectPath: "/tmp/c1", path: "src/foo.ts" }])
    expect(deps.sent).toMatchObject([{ type: "ack", id: "r8b", result: { snapshotChanged: true } }])
    expect(deps.broadcastCount).toBe(1)
  })

  test("chat.ignoreDiffFile — broadcasts when snapshotChanged is true", async () => {
    const deps = makeDeps({ ignoreFile: vi.fn(async () => ({ snapshotChanged: true })) })
    await handleDiffCommand(deps, { type: "chat.ignoreDiffFile", chatId: "c1", path: "src/foo.ts" }, "r9")
    expect(deps.broadcastCount).toBe(1)
  })
})
