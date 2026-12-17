import { useEffect, useRef } from "react"
import { buildTabId, findPaneContainingTab } from "../../lib/paneTree"
import { usePaneLayoutStore } from "../../stores/paneLayoutStore"
import { useTranscriptJumpStore } from "../../stores/transcriptJumpStore"

export function useJumpTargetRouting() {
  const layout = usePaneLayoutStore((store) => store.layout)
  const focusTab = usePaneLayoutStore((store) => store.focusTab)
  const pending = useTranscriptJumpStore((store) => store.pending)
  const cancel = useTranscriptJumpStore((store) => store.cancel)
  const broughtForward = useRef<string | null>(null)

  useEffect(() => {
    if (pending === null || pending.viewer.paneId === null) return
    const tabId = buildTabId({ kind: "chat", chatId: pending.viewer.chatId })
    if (findPaneContainingTab(layout.root, tabId)?.pane.id !== pending.viewer.paneId) {
      cancel(pending.nonce)
      return
    }
    if (broughtForward.current === pending.nonce) return
    broughtForward.current = pending.nonce
    focusTab(tabId)
  }, [cancel, focusTab, layout, pending])
}
