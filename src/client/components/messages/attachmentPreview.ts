import { toError } from "#shared/errors.ts"
import type { DomPort } from "#client/ports/domPort.ts"
import type { HttpPort } from "#client/ports/httpPort.ts"
import type { TimerPort } from "#client/ports/timerPort.ts"
import { domAdapter } from "#client/adapters/dom.adapter.ts"
import { timerAdapter } from "#client/adapters/timer.adapter.ts"
import { fetchFileTextPreview } from "#client/api/files.ts"
import { formatByteSize } from "#client/lib/formatByteSize.ts"

export const TEXT_PREVIEW_LIMIT_BYTES = 1024 * 1024
export const JSON_PREVIEW_LIMIT_BYTES = 256 * 1024
export const TABLE_PREVIEW_ROW_LIMIT = 200
export const TABLE_PREVIEW_COLUMN_LIMIT = 20

const CODE_OR_CONFIG_EXTENSIONS = new Set([
  ".c", ".cc", ".cfg", ".conf", ".cpp", ".cs", ".css", ".env", ".go", ".graphql", ".h", ".hpp", ".html",
  ".ini", ".java", ".js", ".jsonc", ".jsx", ".kt", ".lua", ".mjs", ".php", ".pl", ".properties", ".py",
  ".rb", ".rs", ".scss", ".sh", ".sql", ".swift", ".toml", ".ts", ".tsx", ".txt", ".vue", ".xml", ".yaml",
  ".yml", ".zsh",
])

const ARCHIVE_EXTENSIONS = new Set([".7z", ".bz2", ".gz", ".rar", ".tar", ".tgz", ".xz", ".zip"])
const AUDIO_EXTENSIONS = new Set([".aac", ".flac", ".m4a", ".mp3", ".ogg", ".wav"])
const VIDEO_EXTENSIONS = new Set([".avi", ".m4v", ".mov", ".mp4", ".mkv", ".webm"])

export type AttachmentIconKind =
  | "image"
  | "pdf"
  | "markdown"
  | "json"
  | "table"
  | "code"
  | "text"
  | "archive"
  | "audio"
  | "video"
  | "file"
  | "mermaid"

export type AttachmentPreviewKind =
  | "image"
  | "pdf"
  | "markdown"
  | "text"
  | "json"
  | "table"
  | "audio"
  | "video"
  | "external"

export interface AttachmentPreviewTarget {
  kind: AttachmentPreviewKind
  openInNewTab: boolean
}

export interface TextPreviewResult {
  content: string
  truncated: boolean
}

export interface TablePreviewData {
  rows: string[][]
  rowCount: number
  columnCount: number
  truncatedRows: boolean
  truncatedColumns: boolean
}

export interface FileDescriptor {
  mimeType: string
  displayName: string
  relativePath?: string
  size?: number
}

export function classifyAttachmentPreview(attachment: FileDescriptor): AttachmentPreviewTarget {
  const mimeType = attachment.mimeType.toLowerCase()
  const extension = getFileExtension(attachment.displayName)

  if (mimeType.startsWith("image/")) {
    return { kind: "image", openInNewTab: false }
  }
  if (mimeType === "application/pdf") {
    return { kind: "pdf", openInNewTab: false }
  }
  if (mimeType === "application/json") {
    return (attachment.size ?? 0) <= JSON_PREVIEW_LIMIT_BYTES
      ? { kind: "json", openInNewTab: false }
      : { kind: "external", openInNewTab: true }
  }
  if (isMarkdownAttachment(attachment)) {
    return { kind: "markdown", openInNewTab: false }
  }
  if (mimeType === "text/csv" || mimeType === "text/tab-separated-values") {
    return { kind: "table", openInNewTab: false }
  }
  if (mimeType.startsWith("audio/") || AUDIO_EXTENSIONS.has(extension)) {
    return { kind: "audio", openInNewTab: false }
  }
  if (mimeType.startsWith("video/") || VIDEO_EXTENSIONS.has(extension)) {
    return { kind: "video", openInNewTab: false }
  }
  if (mimeType.startsWith("text/")) {
    return { kind: "text", openInNewTab: false }
  }
  if (CODE_OR_CONFIG_EXTENSIONS.has(extension)) {
    return { kind: "text", openInNewTab: false }
  }
  return { kind: "external", openInNewTab: true }
}

const FRIENDLY_MIME_BY_KIND: Record<AttachmentIconKind, string> = {
  image: "Image",
  pdf: "PDF",
  markdown: "Markdown",
  json: "JSON",
  table: "Table",
  code: "Source",
  text: "Text",
  archive: "Archive",
  audio: "Audio",
  video: "Video",
  file: "File",
  mermaid: "Diagram",
}

export function friendlyMimeLabel(kind: AttachmentIconKind, mimeType?: string): string {
  if (kind === "archive" && mimeType) {
    if (mimeType.includes("zip")) return "ZIP archive"
    if (mimeType.includes("gzip")) return "Gzip archive"
    if (mimeType.includes("x-tar")) return "Tar archive"
  }
  if (kind === "image" && mimeType) {
    const subtype = mimeType.split("/")[1]?.split(";")[0]?.toUpperCase()
    if (subtype) return `${subtype} image`
  }
  return FRIENDLY_MIME_BY_KIND[kind]
}

export interface FileDescription {
  iconKind: AttachmentIconKind
  friendlyType: string
  sizeLabel: string | null
}

export function describeFile(file: FileDescriptor): FileDescription {
  const iconKind = classifyAttachmentIcon(file)
  return {
    iconKind,
    friendlyType: friendlyMimeLabel(iconKind, file.mimeType),
    sizeLabel: file.size !== undefined && file.size > 0 ? formatByteSize(file.size) : null,
  }
}

export function fileAriaLabel(verb: "Preview" | "Download", name: string, description: FileDescription): string {
  return [verb, name, description.friendlyType, description.sizeLabel].filter((part): part is string => Boolean(part)).join(", ")
}

export function classifyAttachmentIcon(attachment: FileDescriptor): AttachmentIconKind {
  const mimeType = attachment.mimeType.toLowerCase()
  const extension = getFileExtension(attachment.displayName)

  if (mimeType.startsWith("image/")) return "image"
  if (mimeType === "application/pdf" || extension === ".pdf") return "pdf"
  if (mimeType === "application/json" || extension === ".json" || extension === ".jsonc") return "json"
  if (isMarkdownAttachment(attachment)) return "markdown"
  if (mimeType === "text/csv" || mimeType === "text/tab-separated-values" || extension === ".csv" || extension === ".tsv") return "table"
  if (mimeType.startsWith("audio/") || AUDIO_EXTENSIONS.has(extension)) return "audio"
  if (mimeType.startsWith("video/") || VIDEO_EXTENSIONS.has(extension)) return "video"
  if (mimeType.includes("zip") || mimeType.includes("archive") || ARCHIVE_EXTENSIONS.has(extension)) return "archive"
  if (isMermaidAttachment(attachment)) return "mermaid"
  if (CODE_OR_CONFIG_EXTENSIONS.has(extension)) {
    if (extension === ".txt") return "text"
    return "code"
  }
  if (mimeType.startsWith("text/")) return "text"
  return "file"
}

export interface AttachmentPreviewPorts {
  dom?: DomPort
  timer?: TimerPort
  http?: HttpPort
}

export async function fetchTextPreview(
  url: string,
  limitBytes: number,
  ports: AttachmentPreviewPorts = {},
): Promise<TextPreviewResult> {
  const dom = ports.dom ?? domAdapter
  const timer = ports.timer ?? timerAdapter
  const controller = typeof AbortController !== "undefined" ? new AbortController() : null
  const timeoutId = controller
    ? timer.setTimeout(() => controller.abort("preview-timeout"), 15000)
    : null

  try {
    return await fetchFileTextPreview(dom.resolveUrl(url), limitBytes, {
      signal: controller?.signal,
      http: ports.http,
    })
  } catch (cause) {
    if (isPreviewTimeout(toError(cause))) {
      throw new Error("Preview request timed out", { cause })
    }
    throw cause
  } finally {
    if (timeoutId !== null) {
      timer.clearTimeout(timeoutId)
    }
  }
}

export function prettifyJson(content: string): string {
  try {
    return `${JSON.stringify(JSON.parse(content), null, 2)}\n`
  } catch {
    return content
  }
}

export function parseDelimitedPreview(content: string, delimiter: "," | "\t"): TablePreviewData {
  const rows = parseDelimitedRows(content, delimiter)
  const rowCount = rows.length
  const columnCount = rows.reduce((max, row) => Math.max(max, row.length), 0)
  const truncatedRows = rowCount > TABLE_PREVIEW_ROW_LIMIT
  const truncatedColumns = columnCount > TABLE_PREVIEW_COLUMN_LIMIT

  return {
    rows: rows.slice(0, TABLE_PREVIEW_ROW_LIMIT).map((row) => row.slice(0, TABLE_PREVIEW_COLUMN_LIMIT)),
    rowCount,
    columnCount,
    truncatedRows,
    truncatedColumns,
  }
}

function getFileExtension(fileName: string) {
  const index = fileName.lastIndexOf(".")
  return index >= 0 ? fileName.slice(index).toLowerCase() : ""
}

function mimeEssence(mimeType: string) {
  return mimeType.split(";")[0]?.trim().toLowerCase() ?? ""
}

function attachmentExtensions(attachment: FileDescriptor): string[] {
  return [getFileExtension(attachment.displayName), getFileExtension(attachment.relativePath ?? "")]
}

const MARKDOWN_MIME_ESSENCES = new Set(["text/markdown", "text/x-markdown"])

function isMarkdownAttachment(attachment: FileDescriptor): boolean {
  if (MARKDOWN_MIME_ESSENCES.has(mimeEssence(attachment.mimeType))) return true
  return attachmentExtensions(attachment).includes(".md")
}

const MERMAID_EXTENSIONS = new Set([".mmd", ".mermaid"])

function isMermaidAttachment(attachment: FileDescriptor): boolean {
  if (mimeEssence(attachment.mimeType) === "text/vnd.mermaid") return true
  return attachmentExtensions(attachment).some((ext) => MERMAID_EXTENSIONS.has(ext))
}

function isPreviewTimeout(error: Error) {
  if (error instanceof DOMException && error.name === "AbortError") {
    return true
  }

  return error.message === "preview-timeout"
}

function parseDelimitedRows(content: string, delimiter: "," | "\t") {
  const rows: string[][] = []
  let currentRow: string[] = []
  let currentCell = ""
  let inQuotes = false

  for (let index = 0; index < content.length; index += 1) {
    const char = content[index]
    const nextChar = content[index + 1]

    if (char === "\"") {
      if (inQuotes && nextChar === "\"") {
        currentCell += "\""
        index += 1
      } else {
        inQuotes = !inQuotes
      }
      continue
    }

    if (!inQuotes && char === delimiter) {
      currentRow.push(currentCell)
      currentCell = ""
      continue
    }

    if (!inQuotes && (char === "\n" || char === "\r")) {
      if (char === "\r" && nextChar === "\n") {
        index += 1
      }
      currentRow.push(currentCell)
      rows.push(currentRow)
      currentRow = []
      currentCell = ""
      continue
    }

    currentCell += char
  }

  if (currentCell.length > 0 || currentRow.length > 0) {
    currentRow.push(currentCell)
    rows.push(currentRow)
  }

  return rows
}
