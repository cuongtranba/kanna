import type { PreviewSource } from "#client/components/messages/file-preview/types.ts"
import type { DomPort } from "#client/ports/domPort.ts"
import type { ClipboardPort } from "#client/ports/clipboardPort.ts"
import { domAdapter } from "#client/adapters/dom.adapter.ts"
import { clipboardAdapter } from "#client/adapters/clipboard.adapter.ts"

export type ShareOutcome = "shared" | "copied" | "failed"

export interface FilePreviewActionsPorts {
  dom?: DomPort
  clipboard?: ClipboardPort
}

export function hasShareableLink(source: PreviewSource): boolean {
  return !source.contentUrl.startsWith("blob:")
}

export async function shareViaWebShare(
  source: PreviewSource,
  ports: FilePreviewActionsPorts = {},
): Promise<ShareOutcome> {
  const dom = ports.dom ?? domAdapter
  const clipboard = ports.clipboard ?? clipboardAdapter
  const absolute = dom.resolveUrl(source.contentUrl)
  if (dom.isWebShareSupported()) {
    try {
      await dom.webShare({ title: source.displayName, url: absolute })
      return "shared"
    } catch (err) {
      if (err instanceof DOMException && err.name === "AbortError") return "shared"
    }
  }
  try {
    await clipboard.writeText(absolute)
    return "copied"
  } catch {
    return "failed"
  }
}

export function downloadFile(source: PreviewSource, ports: FilePreviewActionsPorts = {}): void {
  const dom = ports.dom ?? domAdapter
  dom.triggerDownload(source.contentUrl, source.fileName)
}
