
import type { ClipboardPort } from "#client/ports/clipboardPort.ts"

export const clipboardAdapter: ClipboardPort = {
  writeText(text: string): Promise<void> {
    if (typeof navigator === "undefined" || !navigator.clipboard) {
      return Promise.reject(new Error("Clipboard API not available"))
    }
    return navigator.clipboard.writeText(text)
  },

  readText(): Promise<string> {
    if (typeof navigator === "undefined" || !navigator.clipboard) {
      return Promise.reject(new Error("Clipboard API not available"))
    }
    return navigator.clipboard.readText()
  },
}
