import type { ComposerAttachment } from "#client/stores/chatTabScopedStore.ts"
import { generateUUID } from "#client/lib/utils.ts"

export interface HeldFile {
  readonly id: string
  readonly file: File
  readonly url: string
}

export const NO_HELD_FILES: readonly HeldFile[] = []

export function holdFile(file: File): HeldFile {
  return { id: generateUUID(), file, url: URL.createObjectURL(file) }
}

export function releaseDropped(before: readonly HeldFile[], after: readonly HeldFile[]): void {
  const kept = new Set(after.map((held) => held.id))
  for (const held of before) {
    if (!kept.has(held.id)) URL.revokeObjectURL(held.url)
  }
}

export function heldAttachment({ id, file, url }: HeldFile): ComposerAttachment {
  const isImage = file.type.startsWith("image/")
  return {
    id,
    kind: isImage ? "image" : "file",
    displayName: file.name,
    absolutePath: "",
    relativePath: "",
    contentUrl: url,
    mimeType: file.type || "application/octet-stream",
    size: file.size,
    status: "held",
    ...(isImage ? { previewUrl: url } : {}),
  }
}
