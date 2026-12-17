import { useCallback } from "react"
import type { InspectorSection } from "../../../components/inspector/Inspector"
import { useInspectorStore } from "../../../stores/inspectorStore"
import { useProjectPanelVisibility } from "../../../stores/projectPanelVisibility"
import { useActivateChatTabPane } from "../ChatTabRoot"

export function useOpenInspectorSection(projectId: string | null, onToggleInspector: () => void): (section: InspectorSection) => void {
  const { showRightSidebar } = useProjectPanelVisibility(projectId)
  const setSection = useInspectorStore((store) => store.setSection)
  const requestInspectorFocus = useInspectorStore((store) => store.requestFocus)
  const activatePane = useActivateChatTabPane()
  return useCallback((section: InspectorSection) => {
    activatePane?.()
    setSection(section)
    if (showRightSidebar) requestInspectorFocus()
    else onToggleInspector()
  }, [activatePane, onToggleInspector, requestInspectorFocus, setSection, showRightSidebar])
}
