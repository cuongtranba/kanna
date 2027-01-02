import { useCallback, useMemo } from "react"
import type { InspectorSection } from "#client/components/inspector/Inspector.tsx"
import type { InspectorReviewHandler } from "#client/components/inspector/reviewTarget.tsx"
import { checkoutOwnerKey } from "#client/lib/checkoutOwner.ts"
import { useInspectorStore } from "#client/stores/inspectorStore.ts"
import { useRightSidebarStore } from "#client/stores/rightSidebarStore.ts"
import { useActivateChatTabPane, useChatTabStateStore } from "#client/app/ChatPage/ChatTabRoot.tsx"

function useRevealInspector(): ((projectId: string) => void) {
  const show = useRightSidebarStore((store) => store.show)
  const requestInspectorFocus = useInspectorStore((store) => store.requestFocus)
  const activatePane = useActivateChatTabPane()
  return useCallback((projectId: string) => {
    activatePane?.()
    show(projectId)
    requestInspectorFocus("move")
  }, [activatePane, requestInspectorFocus, show])
}

export function useOpenInspectorSection(): (section: InspectorSection) => void {
  const projectId = useChatTabStateStore((state) => state.activeProjectId)
  const checkoutPath = useChatTabStateStore((state) => state.runtime?.localPath ?? null)
  const ownerKey = useMemo(() => (projectId && checkoutPath ? checkoutOwnerKey(projectId, checkoutPath) : null), [checkoutPath, projectId])
  const setViewMode = useRightSidebarStore((store) => store.setViewMode)
  const setSection = useInspectorStore((store) => store.setSection)
  const reveal = useRevealInspector()
  return useCallback((section: InspectorSection) => {
    if (!projectId) return
    setSection(section)
    if (section === "changes" && ownerKey) setViewMode(ownerKey, "changes")
    reveal(projectId)
  }, [ownerKey, projectId, reveal, setSection, setViewMode])
}

export function useOpenInspectorReview(): InspectorReviewHandler | null {
  const projectId = useChatTabStateStore((state) => state.activeProjectId)
  const chatId = useChatTabStateStore((state) => state.activeChatId)
  const openReview = useInspectorStore((store) => store.openReview)
  const reveal = useRevealInspector()
  const handler = useCallback<InspectorReviewHandler>((review) => {
    if (!projectId || !chatId) return
    openReview(chatId, review)
    reveal(projectId)
  }, [chatId, openReview, projectId, reveal])
  return projectId && chatId ? handler : null
}
