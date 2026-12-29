import { expect, test } from "vite-plus/test"
import { createCodexKannaTools } from "#server/peer-messaging/peer-tools.ts"
import { PeerMessenger } from "#server/peer-messaging/peer-messenger.ts"
import { McpSkillHost } from "#server/mcp-skills/mcp-skill-host.ts"
import { ACME_REFUNDS, createInProcessSkillPort, manualClock, stdioServer } from "#server/mcp-skills/test-helpers/in-process-skill-port.ts"
import { createMemoryAccess } from "#server/memory/memory-access.ts"
import { MemoryStore } from "#server/memory/memory-store.ts"
import { createInMemoryMemoryFiles } from "#server/memory/test-helpers/in-memory-memory-files.ts"
import { MEMORY_SETTINGS_DEFAULTS } from "#shared/settings/memory.ts"

function idleMessenger(): PeerMessenger {
  return new PeerMessenger({
    listChats: () => [],
    getChat: () => null,
    activeStatuses: () => new Map(),
    queuedMessages: () => [],
    globalInbound: () => "accept",
    enqueue: async () => "queued-1",
    startNextQueued: async () => {},
    injectMidTurn: async () => false,
    after: (_delayMs, run) => {
      queueMicrotask(run)
      return () => {}
    },
    whileBlocked: (_runId, _reason, work) => work(),
    now: () => 0,
    newId: () => "id-1",
  })
}

test("Codex chats are offered the wait tool, and a wait nobody answers returns a timeout", async () => {
  const tools = createCodexKannaTools(idleMessenger())
  expect(tools.specs.map((spec) => spec.name)).toEqual(["list_peer_chats", "send_chat_message", "wait_for_chat_message"])
  const result = await tools.call("chat-1", "wait_for_chat_message", { timeout_seconds: 5 })
  expect(result).toEqual({ text: JSON.stringify({ status: "timeout" }), isError: false })
})

test("Codex and Antigravity chats get the memory tools only while memory is on, and save into the chat's project", async () => {
  let enabled = false
  const access = createMemoryAccess(new MemoryStore(createInMemoryMemoryFiles()), () => ({ ...MEMORY_SETTINGS_DEFAULTS, enabled }), false)
  const tools = createCodexKannaTools(idleMessenger(), undefined, { access, projectIdOf: () => "project-a" })
  expect(tools.specs.map((spec) => spec.name)).not.toContain("memory_save")

  enabled = true

  expect(tools.specs.map((spec) => spec.name)).toEqual(expect.arrayContaining(["memory_save", "memory_forget", "memory_read", "memory_search"]))
  const saved = await tools.call("chat-1", "memory_save", {
    scope: "project",
    name: "package-manager",
    description: "This repository uses pnpm",
    type: "feedback",
    content: "Use pnpm, never npm.",
  })
  expect(saved).toEqual({ text: 'Saved project memory "package-manager".', isError: false })
  expect((await access.prompt("project-a", "write"))?.projectIndex).toContain("package-manager")
})

test("a Codex or Antigravity chat can search the MCP skills and load what it finds", async () => {
  const port = await createInProcessSkillPort({ acme: ACME_REFUNDS })
  const host = new McpSkillHost({ port, servers: async () => [stdioServer("acme")], clock: manualClock() })
  const tools = createCodexKannaTools(idleMessenger(), host)
  expect(tools.specs.map((spec) => spec.name)).toEqual(expect.arrayContaining(["search_skills", "read_skill", "read_resource"]))

  const found = await tools.call("chat-1", "search_skills", { query: "refund" })

  expect(found).toEqual({ text: "- acme:refunds — Issue a refund. (acme, skill://acme/refunds/SKILL.md)", isError: false })
})
