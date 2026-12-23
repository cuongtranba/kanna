import { beforeEach, describe, expect, test } from "vite-plus/test"
import { createBoardRegistry, type BoardRegistry } from "#server/board-registry.ts"
import { createBoardStore } from "#server/board-store.adapter.ts"
import type { BoardStore } from "#server/board-store.ts"
import { cardBranchName, cardWorktreeDir, startWork, startWorkView, type StartWorkDeps } from "#server/board-start-work.ts"
import type { BoardTemplateDefinition } from "#shared/boards/types.ts"
import type { GitWorktree, StackBinding } from "#shared/types.ts"
import type { AddWorktreeOpts } from "#server/worktree-store.adapter.ts"

const DEFINITION: BoardTemplateDefinition = {
  columns: [
    { title: "Todo", semantic: "start", colorToken: null, wipLimit: null },
    { title: "Doing", semantic: "active", colorToken: null, wipLimit: null },
    { title: "Done", semantic: "done", colorToken: null, wipLimit: null },
  ],
  cardFields: [],
  mappingDefaults: [],
}

const PIPELINE: BoardTemplateDefinition = {
  columns: [
    { title: "Todo", semantic: "start", colorToken: null, wipLimit: null },
    { title: "Doing", semantic: "active", colorToken: null, wipLimit: null },
    { title: "Test", semantic: null, colorToken: null, wipLimit: null },
    { title: "Done", semantic: "done", colorToken: null, wipLimit: null },
  ],
  cardFields: [],
  mappingDefaults: [],
}

const NO_SEMANTICS: BoardTemplateDefinition = {
  columns: [
    { title: "Inbox", semantic: null, colorToken: null, wipLimit: null },
    { title: "Shipped", semantic: null, colorToken: null, wipLimit: null },
  ],
  cardFields: [],
  mappingDefaults: [],
}

const REPO = "/repo/kanna"

interface Recorder {
  added: AddWorktreeOpts[]
  chats: Array<{ projectId: string; bindings: StackBinding[] }>
  prompts: Array<{ chatId: string; content: string }>
}

let store: BoardStore
let registry: BoardRegistry
let recorder: Recorder

function worktree(path: string, branch: string): GitWorktree {
  return { path, branch, sha: "abc", isPrimary: false, isLocked: false }
}

function makeDeps(overrides: Partial<StartWorkDeps> = {}): StartWorkDeps {
  return {
    registry,
    getProject: (projectId) => (projectId === "project-1" ? { id: projectId, localPath: REPO } : null),
    chatExists: () => false,
    listWorktrees: () => Promise.resolve([worktree(REPO, "main")]),
    localBranchExists: () => Promise.resolve(false),
    addWorktree: (_repoRoot, opts) => {
      recorder.added.push(opts)
      return Promise.resolve(worktree(opts.path, opts.branch))
    },
    createChat: (projectId, options) => {
      recorder.chats.push({ projectId, bindings: options.stackBindings })
      return Promise.resolve({ id: `chat-${recorder.chats.length.toString()}` })
    },
    sendPrompt: (chatId, content) => {
      recorder.prompts.push({ chatId, content })
      return Promise.resolve()
    },
    ...overrides,
  }
}

function seed(definition = DEFINITION) {
  let counter = 0
  store = createBoardStore({
    filePath: ":memory:",
    now: () => 1_700_000_000_000,
    newId: () => `id-${(counter += 1).toString().padStart(4, "0")}`,
  })
  registry = createBoardRegistry({ store })
  recorder = { added: [], chats: [], prompts: [] }

  const board = registry.createBoard({
    owner: { kind: "project", id: "project-1" },
    title: "Sprint",
    definition,
  })
  const columns = registry.listColumns(board.id)
  const card = registry.createCard({
    boardId: board.id,
    columnId: columns[0]!.id,
    title: "Fix: login redirect loop",
    actor: { kind: "user" },
  })
  return { board, columns, card }
}

beforeEach(() => {
  seed()
})

describe("cardBranchName", () => {
  test("derives a readable branch from an external reference", () => {
    expect(cardBranchName("abcd1234-ef", "Fix: login redirect loop", "412")).toBe(
      "card/412-fix-login-redirect-loop",
    )
  })

  test("falls back to a short card id when there is no external reference", () => {
    expect(cardBranchName("abcd1234-efgh", "Add telemetry", null)).toBe("card/abcd1234-add-telemetry")
  })

  test("never emits a trailing or doubled separator", () => {
    const branch = cardBranchName("abcd1234", "  Weird   ***  title!!  ", "7")
    expect(branch).toBe("card/7-weird-title")
    expect(branch.endsWith("-")).toBe(false)
    expect(branch).not.toContain("--")
  })

  test("truncates a very long title without leaving a dangling separator", () => {
    const branch = cardBranchName("abcd1234", "a".repeat(200), "9")
    expect(branch.length).toBeLessThanOrEqual("card/9-".length + 48)
    expect(branch.endsWith("-")).toBe(false)
  })

  test("survives a title with no usable characters", () => {
    expect(cardBranchName("abcd1234", "***", "5")).toBe("card/5")
  })
})

describe("cardWorktreeDir", () => {
  test("is a sibling of the repo, namespaced by repo name", () => {
    expect(cardWorktreeDir("/repo/kanna")).toBe("../.kanna-worktrees/kanna")
  })
})

describe("startWorkView", () => {
  test("previews the branch and changes nothing", async () => {
    const { card } = seed()
    const view = await startWorkView(makeDeps(), card.id)

    expect(view).toEqual({
      status: { kind: "idle" },
      branch: `card/${card.id.slice(0, 8)}-fix-login-redirect-loop`,
      blockedReason: null,
    })
    expect(recorder.added).toEqual([])
    expect(registry.cardDetail(card.id)!.links).toEqual([])
  })

  test("reports a card with no project instead of failing", async () => {
    let counter = 0
    store = createBoardStore({ filePath: ":memory:", now: () => 1, newId: () => `id-${(counter += 1).toString()}` })
    registry = createBoardRegistry({ store })
    recorder = { added: [], chats: [], prompts: [] }
    const board = registry.createBoard({
      owner: { kind: "stack", id: "stack-1" },
      title: "Cross-repo",
      definition: DEFINITION,
    })
    const card = registry.createCard({
      boardId: board.id,
      columnId: registry.listColumns(board.id)[0]!.id,
      title: "Task",
      actor: { kind: "user" },
    })

    const view = await startWorkView(makeDeps(), card.id)
    expect(view.blockedReason).toMatch(/no project/u)
    expect(view.status).toEqual({ kind: "idle" })
  })

  test("a card whose project folder is not a git checkout says why Start work cannot run instead of failing the card", async () => {
    const { card } = seed()
    const view = await startWorkView(makeDeps({ listWorktrees: () => Promise.reject(new Error("fatal: not a git repository")) }), card.id)
    expect(view.blockedReason).toBe(`Start work needs a git checkout, and ${REPO} could not be read as one: fatal: not a git repository`)
    expect(view.status).toEqual({ kind: "idle" })
    await expect(startWork(makeDeps({ listWorktrees: () => Promise.reject(new Error("fatal: not a git repository")) }), card.id)).rejects.toThrow("Start work needs a git checkout")
    expect(recorder.added).toEqual([])
  })

  test("agrees with what startWork then does", async () => {
    const { card } = seed()
    const existing = "/repo/.kanna-worktrees/kanna/card-old"
    registry.addCardLink(card.id, "worktree", existing)
    const deps = makeDeps({
      listWorktrees: () => Promise.resolve([worktree(REPO, "main"), worktree(existing, "card/old")]),
    })

    expect((await startWorkView(deps, card.id)).status).toEqual({ kind: "worktree", worktreePath: existing })
    expect((await startWork(deps, card.id)).worktreePath).toBe(existing)
  })
})

describe("startWork", () => {
  test("creates the branch, worktree, chat and seeded prompt, then moves the card", async () => {
    const { columns, card } = seed()
    const result = await startWork(makeDeps(), card.id)

    expect(result.branch).toBe(`card/${card.id.slice(0, 8)}-fix-login-redirect-loop`)
    expect(recorder.added).toEqual([
      { kind: "new-branch", branch: result.branch, path: result.worktreePath! },
    ])
    expect(result.worktreePath).toBe(
      `/repo/.kanna-worktrees/kanna/card-${card.id.slice(0, 8)}-fix-login-redirect-loop`,
    )

    expect(recorder.chats).toEqual([
      {
        projectId: "project-1",
        bindings: [{ projectId: "project-1", worktreePath: result.worktreePath!, role: "primary" }],
      },
    ])
    expect(recorder.prompts[0]!.chatId).toBe(result.chatId)
    expect(recorder.prompts[0]!.content).toContain("Fix: login redirect loop")

    const links = registry.cardDetail(card.id)!.links
    expect(links.map((link) => link.kind).sort()).toEqual(["chat", "worktree"])

    expect(result.movedToColumnId).toBe(columns[1]!.id)
    expect(store.getCard(card.id)!.columnId).toBe(columns[1]!.id)
    expect(result.reused).toBe(false)
  })

  test("the prompt names the column after the one the card lands in", async () => {
    const { columns, card } = seed(PIPELINE)
    await startWork(makeDeps(), card.id)

    const prompt = recorder.prompts[0]!.content
    expect(prompt).toContain("mcp__kanna__card_move")
    expect(prompt).toContain(`card_id: "${card.id}"`)
    expect(prompt).toContain(`to_column_id: "${columns[2]!.id}"`)
    expect(prompt).toContain("Test")
  })

  test("the prompt asks for no move when the only next column is done", async () => {
    const { card } = seed()
    await startWork(makeDeps(), card.id)
    expect(recorder.prompts[0]!.content).not.toContain("card_move")
  })

  test("advances from the card's own column when the board marks none active", async () => {
    const { columns, card } = seed(NO_SEMANTICS)
    await startWork(makeDeps(), card.id)
    expect(recorder.prompts[0]!.content).toContain(`to_column_id: "${columns[1]!.id}"`)
  })

  test("uses the tracker's reference in the branch name", async () => {
    const { board, card } = seed()
    const binding = registry.bindSync({
      boardId: board.id,
      projectId: null,
      sourceRef: { provider: "github-issues", owner: "o", repo: "r" },
      direction: "pull",
      allowAgentPush: false,
    })
    store.upsertSyncLink({
      cardId: card.id,
      bindingId: binding.id,
      externalId: "412",
      externalUrl: null,
      fieldWatermarks: {},
      lastSyncedAt: 0,
    })

    const result = await startWork(makeDeps(), card.id)
    expect(result.branch).toBe("card/412-fix-login-redirect-loop")
  })

  test("moves nothing when the board marks no column active", async () => {
    const { columns, card } = seed(NO_SEMANTICS)
    const result = await startWork(makeDeps(), card.id)

    expect(result.movedToColumnId).toBeNull()
    expect(store.getCard(card.id)!.columnId).toBe(columns[0]!.id)
    expect(result.chatId).toBeTruthy()
  })

  test("a card already in the active column is not moved again", async () => {
    const { columns, card } = seed()
    registry.moveCard({
      cardId: card.id,
      toColumnId: columns[1]!.id,
      aboveCardId: null,
      belowCardId: null,
      actor: { kind: "user" },
    })
    const before = store.getCard(card.id)!.rank

    const result = await startWork(makeDeps(), card.id)
    expect(result.movedToColumnId).toBe(columns[1]!.id)
    expect(store.getCard(card.id)!.rank).toBe(before)
  })

  test("resumes into the surviving worktree instead of making a second", async () => {
    const { card } = seed()
    const existing = "/repo/.kanna-worktrees/kanna/card-old"
    registry.addCardLink(card.id, "worktree", existing)

    const result = await startWork(
      makeDeps({ listWorktrees: () => Promise.resolve([worktree(REPO, "main"), worktree(existing, "card/old")]) }),
      card.id,
    )

    expect(recorder.added).toEqual([])
    expect(result.worktreePath).toBe(existing)
    expect(recorder.chats[0]!.bindings[0]!.worktreePath).toBe(existing)
    expect(result.reused).toBe(false)
  })

  test("a live chat is opened, and nothing is created", async () => {
    const { card } = seed()
    registry.addCardLink(card.id, "worktree", "/wt/a")
    registry.addCardLink(card.id, "chat", "chat-live")

    const result = await startWork(
      makeDeps({
        chatExists: (chatId) => chatId === "chat-live",
        listWorktrees: () => Promise.resolve([worktree(REPO, "main"), worktree("/wt/a", "card/a")]),
      }),
      card.id,
    )

    expect(result).toMatchObject({ chatId: "chat-live", reused: true, worktreePath: "/wt/a" })
    expect(recorder.added).toEqual([])
    expect(recorder.chats).toEqual([])
    expect(recorder.prompts).toEqual([])
  })

  test("reattaches an existing branch when its worktree is gone", async () => {
    const { card } = seed()
    const result = await startWork(makeDeps({ localBranchExists: () => Promise.resolve(true) }), card.id)

    expect(recorder.added).toEqual([
      { kind: "existing-branch", branch: result.branch, path: result.worktreePath! },
    ])
  })

  test("refuses a card whose project cannot be resolved", async () => {
    let counter = 0
    store = createBoardStore({
      filePath: ":memory:",
      now: () => 1,
      newId: () => `id-${(counter += 1).toString()}`,
    })
    registry = createBoardRegistry({ store })
    recorder = { added: [], chats: [], prompts: [] }
    const board = registry.createBoard({
      owner: { kind: "stack", id: "stack-1" },
      title: "Cross-repo",
      definition: DEFINITION,
    })
    const card = registry.createCard({
      boardId: board.id,
      columnId: registry.listColumns(board.id)[0]!.id,
      title: "Task",
      actor: { kind: "user" },
    })

    await expect(startWork(makeDeps(), card.id)).rejects.toThrow(/no project/u)
  })

  test("refuses when the project is gone", async () => {
    const { card } = seed()
    await expect(startWork(makeDeps({ getProject: () => null }), card.id)).rejects.toThrow(/project/u)
  })

  test("refuses an unknown card", async () => {
    await expect(startWork(makeDeps(), "missing")).rejects.toThrow(/does not exist/u)
  })

  test("keeps the worktree link when chat creation fails", async () => {
    const { card } = seed()
    await expect(
      startWork(makeDeps({ createChat: () => Promise.reject(new Error("no auth")) }), card.id),
    ).rejects.toThrow(/no auth/u)

    expect(registry.cardDetail(card.id)!.links.map((link) => link.kind)).toEqual(["worktree"])
  })
})

describe("a card waits on its blockers", () => {
  function blockedPair(definition = DEFINITION) {
    const { board, columns, card } = seed(definition)
    const blocker = registry.createCard({
      boardId: board.id,
      columnId: columns[0]!.id,
      title: "Ship the API schema",
      actor: { kind: "user" },
    })
    registry.addCardLink(card.id, "blocked_by", blocker.id)
    return { board, columns, card, blocker }
  }

  test("names the blocker rather than reporting a bare refusal", async () => {
    const { card } = blockedPair()
    const view = await startWorkView(makeDeps(), card.id)
    expect(view.blockedReason).toBe('Waiting on "Ship the API schema".')
  })

  test("startWork refuses, and creates neither worktree nor chat", async () => {
    const { card } = blockedPair()
    await expect(startWork(makeDeps(), card.id)).rejects.toThrow(/Ship the API schema/u)
    expect(recorder.added).toEqual([])
    expect(recorder.chats).toEqual([])
  })

  test("moving the blocker to done releases the card", async () => {
    const { columns, card, blocker } = blockedPair()
    registry.moveCard({
      cardId: blocker.id,
      toColumnId: columns[2]!.id,
      aboveCardId: null,
      belowCardId: null,
      actor: { kind: "user" },
    })
    const view = await startWorkView(makeDeps(), card.id)
    expect(view.blockedReason).toBeNull()
  })

  test("archiving the blocker releases the card", async () => {
    const { card, blocker } = blockedPair()
    registry.archiveCard(blocker.id, { kind: "user" })
    expect((await startWorkView(makeDeps(), card.id)).blockedReason).toBeNull()
  })

  test("a board that marks no done column blocks nothing", async () => {
    const { card } = blockedPair(NO_SEMANTICS)
    expect((await startWorkView(makeDeps(), card.id)).blockedReason).toBeNull()
  })

  test("an unblocked card is unaffected", async () => {
    const { blocker } = blockedPair()
    expect((await startWorkView(makeDeps(), blocker.id)).blockedReason).toBeNull()
  })

  test("a card whose chat is already live still opens it", async () => {
    const { card } = blockedPair()
    const deps = makeDeps({ chatExists: () => true })
    registry.addCardLink(card.id, "chat", "chat-live")

    const view = await startWorkView(deps, card.id)
    expect(view.blockedReason).toBeNull()
    expect(view.status).toEqual({ kind: "chat", chatId: "chat-live", worktreePath: null })

    const result = await startWork(deps, card.id)
    expect(result).toMatchObject({ chatId: "chat-live", reused: true })
  })

  test("a blocked card with a leftover worktree still defers, and says so", async () => {
    const { card } = blockedPair()
    const path = "/repo/.kanna-worktrees/kanna/card"
    registry.addCardLink(card.id, "worktree", path)
    const view = await startWorkView(
      makeDeps({ listWorktrees: () => Promise.resolve([worktree(REPO, "main"), worktree(path, "card/x")]) }),
      card.id,
    )
    expect(view.blockedReason).toBe('Waiting on "Ship the API schema".')
    expect(view.status).toEqual({ kind: "worktree", worktreePath: path })
  })
})
