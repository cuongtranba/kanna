import { describe, expect, test } from "vite-plus/test"
import { appendFileSync, mkdirSync, mkdtempSync, rmSync, statSync, writeFileSync } from "node:fs"
import { tmpdir } from "node:os"
import path from "node:path"
import { createClaudeSessionTail, type ClaudeSessionTailStore } from "#server/claude-session-tail.ts"
import { readSessionBytesFrom } from "#server/followed-session-io.adapter.ts"
import { importOneSession } from "#server/claude-session-importer.adapter.ts"
import { parseClaudeSessionFile } from "#server/claude-session-parser.adapter.ts"
import { createTestEventStore } from "#server/storage/test-helpers.ts"

const SESSION_ID = "5d2c8a10-3b4e-4f6a-9c7d-0e1f2a3b4c5d"

function userLine(cwd: string, uuid: string | null, content: string, second: number): string {
  return JSON.stringify({
    type: "user",
    ...(uuid ? { uuid } : {}),
    sessionId: SESSION_ID,
    cwd,
    timestamp: new Date(Date.UTC(2026, 3, 20, 10, 0, second)).toISOString(),
    message: { role: "user", content },
  })
}

function assistantLine(cwd: string, uuid: string, text: string, second: number): string {
  return JSON.stringify({
    type: "assistant",
    uuid,
    sessionId: SESSION_ID,
    cwd,
    timestamp: new Date(Date.UTC(2026, 3, 20, 10, 0, second)).toISOString(),
    message: { role: "assistant", id: `msg-${uuid}`, content: [{ type: "text", text }] },
  })
}

async function followedChat() {
  const root = mkdtempSync(path.join(tmpdir(), "kanna-tail-"))
  const cwd = path.join(root, "project")
  mkdirSync(cwd)
  const sourcePath = path.join(root, "session.jsonl")
  writeFileSync(sourcePath, `${userLine(cwd, "u1", "first prompt", 0)}\n${assistantLine(cwd, "a1", "first answer", 1)}\n`, "utf8")
  const store = createTestEventStore(path.join(root, "data"))
  await store.initialize()
  const parsed = parseClaudeSessionFile(sourcePath)
  if (!parsed) throw new Error("fixture did not parse")
  const outcome = await importOneSession(store, parsed)
  if (outcome.status !== "created") throw new Error(`fixture import ${outcome.status}`)
  const chatId = outcome.chatId
  const reads: { offset: number; bytes: number }[] = []
  const transcriptReads: string[] = []
  const port: ClaudeSessionTailStore = {
    state: store.state,
    getMessages: (id) => {
      transcriptReads.push(id)
      return store.getMessages(id)
    },
    appendMessage: (id, entry) => store.appendMessage(id, entry),
    setSourceHash: (id, hash) => store.setSourceHash(id, hash),
    renameChat: (id, title) => store.renameChat(id, title),
  }
  const tail = createClaudeSessionTail({
    chatId,
    sourcePath,
    store: port,
    readFrom: (filePath, offset) => {
      const bytes = readSessionBytesFrom(filePath, offset)
      reads.push({ offset, bytes: bytes ? bytes.length : -1 })
      return bytes
    },
  })
  const prompts = () => store.getMessages(chatId).flatMap((entry) => (entry.kind === "user_prompt" ? [entry.content] : []))
  return {
    cwd, sourcePath, store, chatId, tail, reads, transcriptReads, prompts,
    append: (text: string) => appendFileSync(sourcePath, text, "utf8"),
    cleanup: () => rmSync(root, { recursive: true, force: true }),
  }
}

describe("ClaudeSessionTail", () => {
  test("a pull after growth reads only the bytes past the last pull and never re-reads the transcript", async () => {
    const chat = await followedChat()
    try {
      await chat.tail.pull()
      const consumed = statSync(chat.sourcePath).size
      const line = `${userLine(chat.cwd, "u2", "second prompt", 2)}\n`
      chat.append(line)
      chat.reads.length = 0
      chat.transcriptReads.length = 0

      await chat.tail.pull()

      expect(chat.reads).toEqual([{ offset: consumed, bytes: Buffer.byteLength(line) }])
      expect(chat.transcriptReads).toEqual([])
      expect(chat.prompts()).toEqual(["first prompt", "second prompt"])

      await chat.tail.pull()
      expect(chat.prompts()).toEqual(["first prompt", "second prompt"])
    } finally {
      chat.cleanup()
    }
  })

  test("a partial trailing line is imported once, when Claude Code finishes writing it", async () => {
    const chat = await followedChat()
    try {
      await chat.tail.pull()
      const line = userLine(chat.cwd, "u2", "second prompt", 2)
      chat.append(line.slice(0, 40))
      await chat.tail.pull()
      expect(chat.prompts()).toEqual(["first prompt"])

      chat.append(`${line.slice(40)}\n`)
      await chat.tail.pull()
      await chat.tail.pull()
      expect(chat.prompts()).toEqual(["first prompt", "second prompt"])
    } finally {
      chat.cleanup()
    }
  })

  test("keeps the chat's source hash equal to the whole file's, so a later bulk import skips the chat", async () => {
    const chat = await followedChat()
    try {
      await chat.tail.pull()
      chat.append(`${userLine(chat.cwd, null, "no uuid prompt", 2)}\n`)
      await chat.tail.pull()

      const parsed = parseClaudeSessionFile(chat.sourcePath)
      if (!parsed) throw new Error("source did not parse")
      expect(chat.store.state.chatsById.get(chat.chatId)?.sourceHash).toBe(parsed.sourceHash)
      expect(await importOneSession(chat.store, parsed)).toEqual({ status: "skipped", chatId: chat.chatId })
      expect(chat.prompts()).toEqual(["first prompt", "no uuid prompt"])
    } finally {
      chat.cleanup()
    }
  })

  test("records a bulk import appended while following are not appended again by the tail", async () => {
    const chat = await followedChat()
    try {
      await chat.tail.pull()
      chat.append(`${userLine(chat.cwd, "u2", "second prompt", 2)}\n`)
      const parsed = parseClaudeSessionFile(chat.sourcePath)
      if (!parsed) throw new Error("source did not parse")
      await importOneSession(chat.store, parsed)
      chat.append(`${userLine(chat.cwd, "u3", "third prompt", 3)}\n`)

      await chat.tail.pull()

      expect(chat.prompts()).toEqual(["first prompt", "second prompt", "third prompt"])
    } finally {
      chat.cleanup()
    }
  })

  test("a record without a uuid is imported exactly once across later pulls", async () => {
    const chat = await followedChat()
    try {
      await chat.tail.pull()
      chat.append(`${userLine(chat.cwd, null, "no uuid prompt", 2)}\n`)
      await chat.tail.pull()
      chat.append(`${assistantLine(chat.cwd, "a2", "second answer", 3)}\n`)
      await chat.tail.pull()

      expect(chat.prompts()).toEqual(["first prompt", "no uuid prompt"])
    } finally {
      chat.cleanup()
    }
  })

  test("a custom title written during the live tail renames a chat that still carries its derived title", async () => {
    const chat = await followedChat()
    try {
      expect(chat.store.state.chatsById.get(chat.chatId)?.title).toBe("first prompt")
      await chat.tail.pull()
      chat.append(`${JSON.stringify({ type: "custom-title", customTitle: "Renamed in Claude Code", sessionId: SESSION_ID })}\n`)
      await chat.tail.pull()

      expect(chat.store.state.chatsById.get(chat.chatId)?.title).toBe("Renamed in Claude Code")
    } finally {
      chat.cleanup()
    }
  })
})
