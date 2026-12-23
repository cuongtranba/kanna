import { useCallback, useMemo } from "react"
import type { InspectorSection } from "#client/components/inspector/Inspector.tsx"
import { checkoutOwnerKey } from "#client/lib/checkoutOwner.ts"
import { useInspectorStore } from "#client/stores/inspectorStore.ts"
import { useRightSidebarStore } from "#client/stores/rightSidebarStore.ts"
import { useActivateChatTabPane, useChatTabState } from "#client/app/ChatPage/ChatTabRoot.tsx"

export function useOpenInspectorSection(): (section: InspectorSection) => void {
  const state = useChatTabState()
  const projectId = state.activeProjectId
  const checkoutPath = state.runtime?.localPath ?? null
  const ownerKey = useMemo(() => (projectId && checkoutPath ? checkoutOwnerKey(projectId, checkoutPath) : null), [checkoutPath, projectId])
  const show = useRightSidebarStore((store) => store.show)
  const setViewMode = useRightSidebarStore((store) => store.setViewMode)
  const setSection = useInspectorStore((store) => store.setSection)
  const requestInspectorFocus = useInspectorStore((store) => store.requestFocus)
  const activatePane = useActivateChatTabPane()
  return useCallback((section: InspectorSection) => {
    if (!projectId) return
    activatePane?.()
    setSection(section)
    if (section === "changes" && ownerKey) setViewMode(ownerKey, "changes")
    show(projectId)
    requestInspectorFocus("move")
  }, [activatePane, ownerKey, projectId, requestInspectorFocus, setSection, setViewMode, show])
}
