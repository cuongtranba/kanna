import { describe, expect, test } from "vite-plus/test"
import type { DatasetDecl } from "#shared/genui/index.ts"
import { datasetFreezeKey, datasetDeclSchema } from "#shared/genui/index.ts"
import { CHAT_SNAPSHOT_VERSION, type FrozenDataset } from "#shared/session-share/types.ts"
import type { TranscriptEntry } from "#shared/transcript-types.ts"
import { buildChatSnapshot, type SnapshotSources } from "#server/session-share/snapshot-builder.ts"
import { createSnapshotSources, type SnapshotChatStore, type SnapshotDatasetFreezer } from "#server/session-share/snapshot-sources.ts"

const SALES_DATASET = { source: "file", path: "reports/sales.csv", metrics: { revenue: { format: "number" } }, dimensions: { region: {} } }

const REPORT_VIEW = [
  "Here is the report:",
  "```kanna-ui",
  JSON.stringify({
    version: 1,
    root: "total",
    datasets: {
      sales: SALES_DATASET,
      notes: { source: "inline", rows: [{ region: "north", revenue: 1 }], metrics: { revenue: {} } },
    },
    elements: {
      total: { type: "FinancialMetric", props: { dataset: "sales", metric: "revenue" } },
    },
  }),
  "```",
].join("\n")

const TRANSCRIPT: TranscriptEntry[] = [
  { kind: "system_init", _id: "e0", createdAt: 0, provider: "claude", model: "claude-opus", tools: [], agents: [], slashCommands: [], mcpServers: [] },
  { kind: "account_info", _id: "e1", createdAt: 1, accountInfo: { email: "owner@example.com" } },
  {
    kind: "user_prompt",
    _id: "e2",
    createdAt: 2,
    content: "show the report",
    origin: { kind: "remote_mcp", clientId: "mcp-client-id-1", via: "oauth", tool: "send_message", callId: "call-id-1" },
    attachments: [{ id: "a1", kind: "file", displayName: "secret.pdf", absolutePath: "/Users/owner/secret.pdf", relativePath: "./secret.pdf", contentUrl: "/api/x", mimeType: "application/pdf", size: 1 }],
  },
  { kind: "tool_call", _id: "e3", createdAt: 3, tool: { kind: "tool", toolKind: "read_file", toolName: "Read", toolId: "toolu_1", input: { filePath: "/repo/a.ts" } } },
  { kind: "tool_result", _id: "e4", createdAt: 4, toolId: "toolu_1", content: "file body", debugRaw: JSON.stringify({ tool_use_result: { file: "copy of file body" } }) },
  { kind: "tool_call", _id: "q1", createdAt: 4, tool: { kind: "tool", toolKind: "ask_user_question", toolName: "AskUserQuestion", toolId: "toolu_q", input: { questions: [] } } },
  { kind: "tool_result", _id: "q2", createdAt: 4, toolId: "toolu_q", content: "answered", debugRaw: JSON.stringify({ tool_use_result: { answers: { pick: "a" } }, requestHeaders: { authorization: "Bearer secret" } }) },
  { kind: "assistant_text", _id: "e5", createdAt: 5, text: REPORT_VIEW, debugRaw: "{\"raw\":\"provider payload\"}" },
  { kind: "assistant_text", _id: "e6", createdAt: 6, text: "hidden", hidden: true },
]

function sources(frozen: FrozenDataset = { status: "ok", rows: [{ region: "north", revenue: 10 }] }): SnapshotSources & { frozenDecls: DatasetDecl[] } {
  const frozenDecls: DatasetDecl[] = []
  return {
    frozenDecls,
    getChat: () => ({ id: "c1", title: "t", createdAt: 1 }),
    getTranscript: () => TRANSCRIPT,
    freezeDataset: (_chatId, decl) => {
      frozenDecls.push(decl)
      return Promise.resolve(frozen)
    },
    getAttachments: () => [],
  }
}

async function builtSnapshot(src: SnapshotSources, chatId: string) {
  const snap = await buildChatSnapshot(src, chatId)
  if (snap === null) throw new Error(`no snapshot for ${chatId}`)
  return snap
}

describe("buildChatSnapshot", () => {
  test("publishes the conversation the chat renders and withholds account details, attachments and raw provider payloads beyond what a tool card reads", async () => {
    const snap = await builtSnapshot(sources(), "c1")
    expect(snap.version).toBe(CHAT_SNAPSHOT_VERSION)
    expect(snap.entries.map((entry) => entry._id)).toEqual(["e2", "e3", "e4", "q1", "q2", "e5"])
    const published = JSON.stringify(snap)
    expect(published).not.toContain("owner@example.com")
    expect(published).not.toContain("/Users/owner/secret.pdf")
    expect(published).not.toContain("Bearer secret")
    expect(published).not.toContain("mcp-client-id-1")
    expect(published).not.toContain("provider payload")
    expect(published).not.toContain("copy of file body")
    const answer = snap.entries.find((entry) => entry._id === "q2")
    expect(answer?.debugRaw).toBe(JSON.stringify({ tool_use_result: { answers: { pick: "a" } } }))
  })

  test("freezes the rows of every non-inline dataset a view declares, keyed so the viewer can find them", async () => {
    const src = sources()
    const snap = await builtSnapshot(src, "c1")
    expect(src.frozenDecls.map((decl) => decl.source)).toEqual(["file"])
    const key = datasetFreezeKey(datasetDeclSchema.parse(SALES_DATASET))
    expect(snap.datasets[key]).toEqual({ status: "ok", rows: [{ region: "north", revenue: 10 }] })
  })

  test("returns null when the chat is unknown", async () => {
    const src: SnapshotSources = { ...sources(), getChat: () => null }
    expect(await buildChatSnapshot(src, "missing")).toBeNull()
  })
})

describe("buildChatSnapshot — retracted messages", () => {
  test("publishes no entry of a message the provider retracted", async () => {
    const transcript: TranscriptEntry[] = [
      { kind: "assistant_text", _id: "w1", messageId: "A", createdAt: 1, text: "withdrawn reply" },
      { kind: "tool_call", _id: "w2", messageId: "A", createdAt: 2, tool: { kind: "tool", toolKind: "bash", toolName: "Bash", toolId: "toolu_A", input: { command: "ls" } } },
      { kind: "status", _id: "r", messageId: "B", createdAt: 3, status: "Retracted 1 earlier message", hidden: true, retractedMessageIds: ["A"] },
      { kind: "assistant_text", _id: "k1", messageId: "B", createdAt: 4, text: "kept reply" },
    ]
    const snap = await builtSnapshot({ ...sources(), getTranscript: () => transcript }, "c1")
    expect(snap.entries.map((entry) => entry._id)).toEqual(["k1"])
  })
})

describe("buildChatSnapshot over createSnapshotSources", () => {
  function countingStore(chat: { id: string; title?: string | null; createdAt?: number } | null, transcript: TranscriptEntry[]) {
    const reads: string[] = []
    const store: SnapshotChatStore = {
      getChat: () => chat,
      getMessages: (chatId) => {
        reads.push(chatId)
        return transcript
      },
    }
    const datasets: SnapshotDatasetFreezer = { freeze: () => Promise.resolve({ status: "ok", rows: [] }) }
    return { reads, sources: createSnapshotSources(store, datasets) }
  }

  const secondInit: TranscriptEntry = { kind: "system_init", _id: "e9", createdAt: 9, provider: "claude", model: "claude-later", tools: [], agents: [], slashCommands: [], mcpServers: [] }

  test("reads the transcript once and reports the model of the first system_init", async () => {
    const { reads, sources: src } = countingStore({ id: "c1", title: "Report", createdAt: 7 }, [...TRANSCRIPT, secondInit])
    const snap = await builtSnapshot(src, "c1")
    expect(reads).toEqual(["c1"])
    expect(snap.chatMeta).toEqual({ id: "c1", title: "Report", model: "claude-opus", createdAt: 7 })
  })

  test("reports an unknown model and an untitled chat when the transcript has no system_init", async () => {
    const { reads, sources: src } = countingStore({ id: "c1" }, TRANSCRIPT.filter((entry) => entry.kind !== "system_init"))
    const snap = await builtSnapshot(src, "c1")
    expect(reads).toEqual(["c1"])
    expect(snap.chatMeta).toEqual({ id: "c1", title: "Untitled chat", model: "unknown", createdAt: 0 })
  })

  test("returns null for an unknown chat without reading any transcript", async () => {
    const { reads, sources: src } = countingStore(null, TRANSCRIPT)
    expect(await buildChatSnapshot(src, "missing")).toBeNull()
    expect(reads).toEqual([])
  })
})
