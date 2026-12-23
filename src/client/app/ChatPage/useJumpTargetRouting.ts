import { useEffect, useRef } from "react"
import { buildTabId, findPaneContainingTab } from "#client/lib/paneTree/index.ts"
import { usePaneLayoutStore } from "#client/stores/paneLayoutStore.ts"
import { useTranscriptJumpStore } from "#client/stores/transcriptJumpStore.ts"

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
