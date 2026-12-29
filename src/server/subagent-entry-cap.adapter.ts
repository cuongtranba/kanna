import { createHash } from "node:crypto"
import { mkdir, writeFile } from "node:fs/promises"
import path from "node:path"
import type { TranscriptEntry, ToolResultEntry } from "#shared/types.ts"
import { isRecord } from "#shared/errors.ts"
import { PERSISTED_OUTPUT_THRESHOLD_BYTES, wrapPersistedOutput } from "#shared/persisted-output.ts"
import { subagentResultsDir } from "#server/paths.ts"


interface CapArgs {
  entry: TranscriptEntry
  chatId: string
  runId: string
  projectId: string
  kannaRoot: string
}

interface ContentSizeInfo {
  size: number
  isJson: boolean
  serialized: string
}

function measureContent(content: ToolResultEntry["content"]): ContentSizeInfo | null {
  if (typeof content === "string") {
    return {
      size: Buffer.byteLength(content, "utf8"),
      isJson: false,
      serialized: content,
    }
  }
  if (Array.isArray(content)) {
    const serialized = JSON.stringify(content, null, 2)
    return {
      size: Buffer.byteLength(serialized, "utf8"),
      isJson: true,
      serialized,
    }
  }
  return null
}

function safeBasename(toolId: string): string {
  const cleaned = toolId.replace(/[^a-zA-Z0-9_-]/g, "_").replace(/_+/g, "_").slice(0, 200)
  return cleaned.length > 0 ? cleaned : "tool"
}

function shortContentHash(serialized: string): string {
  return createHash("sha256").update(serialized).digest("hex").slice(0, 8)
}

function dirFor(args: Omit<CapArgs, "entry">): string {
  return subagentResultsDir(args.kannaRoot, args.projectId, args.chatId, args.runId)
}

function isToolResultEntry(entry: TranscriptEntry): entry is ToolResultEntry {
  return entry.kind === "tool_result"
}

export async function writeSubagentReply(args: Omit<CapArgs, "entry"> & { text: string }): Promise<string> {
  const dir = dirFor(args)
  await mkdir(dir, { recursive: true })
  const filePath = path.join(dir, `reply.${shortContentHash(args.text)}.txt`)
  await writeFile(filePath, args.text, "utf-8")
  return filePath
}

export async function capTranscriptEntry(args: CapArgs): Promise<TranscriptEntry> {
  if (!isToolResultEntry(args.entry)) return args.entry
  const entry = args.entry
  const info = measureContent(entry.content)
  if (!info || info.size <= PERSISTED_OUTPUT_THRESHOLD_BYTES) return entry

  const dir = dirFor(args)
  await mkdir(dir, { recursive: true })
  const ext = info.isJson ? "json" : "txt"
  const hash = shortContentHash(info.serialized)
  const filePath = path.join(dir, `${safeBasename(entry.toolId)}.${hash}.${ext}`)
  try {
    await writeFile(filePath, info.serialized, { encoding: "utf-8", flag: "wx" })
  } catch (err) {
    const code = isRecord(err) && typeof err.code === "string" ? err.code : undefined
    if (code !== "EEXIST") throw err
  }
  const message = wrapPersistedOutput({ filePath, originalSize: info.size, serialized: info.serialized })
  return {
    ...entry,
    content: message,
    persisted: {
      filePath,
      originalSize: info.size,
      isJson: info.isJson,
      truncated: true,
    },
  }
}
