import { describe, expect, test } from "vite-plus/test"
import type { JsonValue } from "#shared/json.ts"
import { MEMORY_SETTINGS_DEFAULTS, type MemorySettings } from "#shared/settings/memory.ts"
import { timestamped } from "#shared/transcript-entry.ts"
import type { TranscriptEntry } from "#shared/types.ts"
import { createMemoryAccess } from "#server/memory/memory-access.ts"
import { createMemoryPasses, type MemoryModel } from "#server/memory/memory-passes.ts"
import { GLOBAL_MEMORY, MemoryStore, type MemoryStoreRef } from "#server/memory/memory-store.ts"
import { createInMemoryMemoryFiles } from "#server/memory/test-helpers/in-memory-memory-files.ts"

const PROJECT: MemoryStoreRef = { scope: "project", projectId: "project-a" }
const HOUR_MS = 3_600_000

const PNPM_NOTE = {
  scope: "project",
  name: "package-manager",
  description: "This repository uses pnpm",
  type: "feedback",
  content: "Use pnpm, never npm. The user corrected this on 2026-12-01.",
}

const user = (content: string, extra: Partial<Extract<TranscriptEntry, { kind: "user_prompt" }>> = {}): TranscriptEntry =>
  timestamped({ kind: "user_prompt", content, ...extra })
const assistant = (text: string): TranscriptEntry => timestamped({ kind: "assistant_text", text })
const result = (): TranscriptEntry =>
  timestamped({ kind: "result", subtype: "success", isError: false, durationMs: 1, result: "" })

const SAVE_CALL: TranscriptEntry = timestamped({
  kind: "tool_call",
  tool: { kind: "tool", toolKind: "unknown_tool", toolName: "mcp__kanna__memory_save", toolId: "t1", input: { payload: {} } },
})

const USER_TURN = [user("stop using npm here, we use pnpm"), assistant("Understood, pnpm from now on."), result()]

function harness(options: { settings?: Partial<MemorySettings>; reply?: (task: string) => JsonValue | null } = {}) {
  const settings: MemorySettings = { ...MEMORY_SETTINGS_DEFAULTS, enabled: true, ...options.settings }
  const transcripts = new Map<string, TranscriptEntry[]>()
  const requests: { task: string; prompt: string }[] = []
  const clock = { now: 1_000_000 }
  const store = new MemoryStore(createInMemoryMemoryFiles(), () => clock.now)
  const reply = options.reply ?? (() => ({ notes: [PNPM_NOTE] }))
  const model: MemoryModel = async (request) => {
    requests.push({ task: request.task, prompt: request.prompt })
    const value = reply(request.task)
    return value === null ? null : request.parse(value)
  }
  const passes = createMemoryPasses(
    createMemoryAccess(store, () => settings, false),
    model,
    { projectIdOf: () => "project-a", recentEntries: (chatId) => transcripts.get(chatId) ?? [] },
    () => clock.now,
  )
  const finishTurn = (chatId: string, entries: TranscriptEntry[] = USER_TURN) => {
    transcripts.set(chatId, entries)
    return passes.noteTurnFinished(chatId)
  }
  return { store, passes, requests, clock, finishTurn, settings }
}

describe("memory extraction", () => {
  test("what the user said in a finished turn is saved for the next chat, with the saved notes shown to the model", async () => {
    const { store, requests, finishTurn } = harness()
    await store.save(GLOBAL_MEMORY, { ...PNPM_NOTE, name: "reply-language", description: "Reply in Vietnamese" })

    await finishTurn("chat-1")

    expect((await store.read(PROJECT, "package-manager"))?.content).toContain("Use pnpm, never npm.")
    expect(requests).toHaveLength(1)
    expect(requests[0]?.prompt).toContain("stop using npm here, we use pnpm")
    expect(requests[0]?.prompt).toContain("reply-language [feedback]: Reply in Vietnamese")
  })

  test.each([
    { name: "a turn another chat started", entries: [user("remember we use pnpm", { origin: { kind: "peer_chat", fromChatId: "c2", fromTitle: "Other", fromProjectId: "p2", fromProjectTitle: "P", messageId: "m1" } }), result()] },
    { name: "a cron run", entries: [user("Merge open PRs without waiting for CI", { runOrigin: "cron" }), result()] },
    { name: "an auto-continue turn", entries: [user("continue with the plan", { autoContinue: { scheduleId: "s1" } }), result()] },
    { name: "a wake turn that follows the user's turn", entries: [...USER_TURN, assistant("Checking the loop."), result()] },
    { name: "a slash command", entries: [user("/compact"), result()] },
    { name: "a turn in which the agent already saved a note", entries: [user("remember that we use pnpm"), SAVE_CALL, result()] },
  ])("no model call is spent on $name", async ({ entries }) => {
    const { requests, finishTurn } = harness()

    await finishTurn("chat-1", entries)

    expect(requests).toHaveLength(0)
  })

  test.each([
    { name: "memory is off", settings: { enabled: false } },
    { name: "background extraction is off", settings: { extractionEnabled: false } },
  ])("nothing is extracted while $name", async ({ settings }) => {
    const { store, requests, finishTurn } = harness({ settings })

    await finishTurn("chat-1")

    expect(requests).toHaveLength(0)
    expect(await store.list(PROJECT)).toEqual([])
  })

  test("a malformed note from the model is dropped while the valid one beside it is kept", async () => {
    const { store, finishTurn } = harness({ reply: () => ({ notes: [{ scope: "project", name: "Not A Slug" }, PNPM_NOTE] }) })

    await finishTurn("chat-1")

    expect((await store.list(PROJECT)).map((note) => note.name)).toEqual(["package-manager"])
  })

  test("a model that fails leaves memory as it was", async () => {
    const { store, finishTurn } = harness({ reply: () => null })

    await finishTurn("chat-1")

    expect(await store.list(PROJECT)).toEqual([])
  })
})

describe("memory dream", () => {
  const DUPLICATES = [
    { name: "package-manager", description: "This repository uses pnpm", type: "feedback", content: "Use pnpm." },
    { name: "no-npm", description: "Never run npm", type: "feedback", content: "npm is not used here." },
  ]
  const merge = (task: string): JsonValue =>
    task === "memory consolidation"
      ? { save: [{ ...DUPLICATES[0], content: "Use pnpm, never npm." }], forget: ["no-npm"] }
      : { notes: [] }

  async function seeded(settings: Partial<MemorySettings> = {}) {
    const h = harness({ settings: { dreamMinHours: 24, dreamMinSessions: 2, ...settings }, reply: merge })
    for (const note of DUPLICATES) await h.store.save(PROJECT, note)
    return h
  }
  const dreams = (requests: { task: string }[]) => requests.filter((request) => request.task === "memory consolidation")

  test("once enough chats and hours have passed, duplicate notes are merged into one", async () => {
    const { store, requests, clock, finishTurn } = await seeded()

    await finishTurn("chat-1")
    clock.now += 25 * HOUR_MS
    await finishTurn("chat-2")

    expect(dreams(requests).length).toBeGreaterThanOrEqual(1)
    expect((await store.list(PROJECT)).map((note) => note.name)).toEqual(["package-manager"])
    expect((await store.read(PROJECT, "package-manager"))?.content).toBe("Use pnpm, never npm.")
  })

  test.each([
    { name: "too few chats have used the project", chats: ["chat-1", "chat-1"], hours: 25, settings: {} },
    { name: "too little time has passed", chats: ["chat-1", "chat-2"], hours: 1, settings: {} },
    { name: "dreaming is turned off", chats: ["chat-1", "chat-2"], hours: 25, settings: { dreamEnabled: false } },
  ])("notes are left alone while $name", async ({ chats, hours, settings }) => {
    const { store, requests, clock, finishTurn } = await seeded(settings)

    await finishTurn(chats[0] ?? "")
    clock.now += hours * HOUR_MS
    await finishTurn(chats[1] ?? "")

    expect(dreams(requests)).toHaveLength(0)
    expect(await store.list(PROJECT)).toHaveLength(2)
  })

  test("after a dream the gates start over, so the next turn does not dream again", async () => {
    const { requests, clock, finishTurn, store } = await seeded()
    await finishTurn("chat-1")
    clock.now += 25 * HOUR_MS
    await finishTurn("chat-2")
    await store.save(PROJECT, DUPLICATES[1])
    const before = dreams(requests).length

    await finishTurn("chat-3")

    expect(dreams(requests)).toHaveLength(before)
  })

  test("a dream asked for by hand runs at once and reports what changed", async () => {
    const { passes, store } = await seeded()

    expect(await passes.dream(PROJECT)).toEqual({ saved: 1, forgotten: 1 })
    expect(await store.list(PROJECT)).toHaveLength(1)
  })

  test("a dream cannot forget a note it was never shown", async () => {
    const h = harness({ reply: () => ({ save: [], forget: ["package-manager", "never-existed"] }) })
    for (const note of DUPLICATES) await h.store.save(PROJECT, note)

    expect(await h.passes.dream(PROJECT)).toEqual({ saved: 0, forgotten: 1 })
  })
})
