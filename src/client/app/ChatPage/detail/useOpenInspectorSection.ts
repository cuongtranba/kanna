import { useCallback, useMemo } from "react"
import type { InspectorSection } from "../../../components/inspector/Inspector"
import { checkoutOwnerKey } from "../../../lib/checkoutOwner"
import { useInspectorStore } from "../../../stores/inspectorStore"
import { useRightSidebarStore } from "../../../stores/rightSidebarStore"
import { useActivateChatTabPane, useChatTabState } from "../ChatTabRoot"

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
