import { describe, expect, test } from "vite-plus/test"
import { createMemoryAccess, type MemoryToolContext } from "#server/memory/memory-access.ts"
import { MemoryStore } from "#server/memory/memory-store.ts"
import { createInMemoryMemoryFiles } from "#server/memory/test-helpers/in-memory-memory-files.ts"
import { renderMemoryPromptSection } from "#shared/memory/prompt.ts"
import { MEMORY_SETTINGS_DEFAULTS } from "#shared/settings/memory.ts"

const MAIN_CHAT: MemoryToolContext = { projectId: "project-a", writable: true }
const SUBAGENT: MemoryToolContext = { projectId: "project-a", writable: false }

const PNPM_NOTE = {
  scope: "project",
  name: "package-manager",
  description: "This repository uses pnpm",
  type: "feedback",
  content: "Use pnpm, never npm. The user corrected this on 2026-12-01.",
}

function memory(options: { enabled?: boolean; disabledByEnv?: boolean } = {}) {
  return createMemoryAccess({
    store: new MemoryStore(createInMemoryMemoryFiles()),
    settings: () => ({ ...MEMORY_SETTINGS_DEFAULTS, enabled: options.enabled ?? true }),
    disabledByEnv: options.disabledByEnv ?? false,
  })
}

describe("memory access", () => {
  test("a note saved in one chat is listed in the next chat's prompt and readable in full", async () => {
    const access = memory()

    expect(await access.call(MAIN_CHAT, "memory_save", PNPM_NOTE)).toEqual({
      text: 'Saved project memory "package-manager".',
      isError: false,
    })

    const prompt = await access.prompt("project-a", "write")
    expect(prompt?.projectIndex).toContain("package-manager [feedback]: This repository uses pnpm")
    const read = await access.call(MAIN_CHAT, "memory_read", { scope: "project", name: "package-manager" })
    expect(read?.text).toContain("Use pnpm, never npm.")
  })

  test("a project's notes stay out of another project, while global notes reach every project", async () => {
    const access = memory()
    await access.call(MAIN_CHAT, "memory_save", PNPM_NOTE)
    await access.call(MAIN_CHAT, "memory_save", { ...PNPM_NOTE, scope: "global", name: "reply-language", description: "Reply in Vietnamese", type: "user", content: "The user prefers Vietnamese replies." })

    const other = await access.prompt("project-b", "write")
    expect(other?.projectIndex).toBe("")
    expect(other?.globalIndex).toContain("reply-language")
    const found = await access.call({ projectId: "project-b", writable: true }, "memory_search", { query: "pnpm vietnamese" })
    expect(found?.text).toBe("- global/reply-language [user]: Reply in Vietnamese")
  })

  test("a read-only run reads notes but is refused when it saves or forgets", async () => {
    const access = memory()
    await access.call(MAIN_CHAT, "memory_save", PNPM_NOTE)

    expect((await access.call(SUBAGENT, "memory_save", { ...PNPM_NOTE, name: "other" }))?.isError).toBe(true)
    expect((await access.call(SUBAGENT, "memory_forget", { scope: "project", name: "package-manager" }))?.isError).toBe(true)
    expect((await access.call(SUBAGENT, "memory_read", { scope: "project", name: "package-manager" }))?.isError).toBe(false)
  })

  test("forgetting a note removes it from the next prompt", async () => {
    const access = memory()
    await access.call(MAIN_CHAT, "memory_save", PNPM_NOTE)

    expect((await access.call(MAIN_CHAT, "memory_forget", { scope: "project", name: "package-manager" }))?.isError).toBe(false)

    expect((await access.prompt("project-a", "write"))?.projectIndex).toBe("")
  })

  test.each([
    { name: "the setting is off", options: { enabled: false } },
    { name: "KANNA_DISABLE_MEMORY overrides the setting", options: { enabled: true, disabledByEnv: true } },
  ])("when $name, no prompt section is offered and tools are refused", async ({ options }) => {
    const access = memory(options)

    expect(await access.prompt("project-a", "write")).toBeUndefined()
    expect(await access.call(MAIN_CHAT, "memory_save", PNPM_NOTE)).toEqual({
      text: "Memory is turned off in Kanna's settings.",
      isError: true,
    })
  })

  test("a chat without a project is told to use the global store", async () => {
    const access = memory()

    const outcome = await access.call({ projectId: null, writable: true }, "memory_save", PNPM_NOTE)

    expect(outcome?.isError).toBe(true)
    expect(outcome?.text).toContain("global store")
  })

  test("a tool that is not a memory tool is left to the other tool handlers", async () => {
    expect(await memory().call(MAIN_CHAT, "send_chat_message", {})).toBeNull()
  })
})

describe("memory prompt section", () => {
  const indexes = { projectIndex: "- package-manager [feedback]: This repository uses pnpm", globalIndex: "" }

  test("a main chat is told how to read, verify and save notes", () => {
    const section = renderMemoryPromptSection({ ...indexes, access: "write" })

    expect(section).toContain("- package-manager [feedback]: This repository uses pnpm")
    expect(section).toContain("memory_read")
    expect(section).toContain("memory_save")
    expect(section).toContain("check that it still exists")
  })

  test("a read-only run is not told to save, and a run without tools is not pointed at them", () => {
    const readOnly = renderMemoryPromptSection({ ...indexes, access: "read" })
    const noTools = renderMemoryPromptSection({ ...indexes, access: "none" })

    expect(readOnly).toContain("memory_read")
    expect(readOnly).not.toContain("memory_save")
    expect(noTools).not.toContain("memory_read")
    expect(noTools).toContain("package-manager")
  })
})
