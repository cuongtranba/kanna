import { useCallback } from "react"
import type { InspectorSection } from "../../../components/inspector/Inspector"
import { useInspectorStore } from "../../../stores/inspectorStore"
import { useProjectPanelVisibility } from "../../../stores/projectPanelVisibility"

export function useOpenInspectorSection(projectId: string | null, onToggleInspector: () => void): (section: InspectorSection) => void {
  const { showRightSidebar } = useProjectPanelVisibility(projectId)
  const setSection = useInspectorStore((store) => store.setSection)
  const requestInspectorFocus = useInspectorStore((store) => store.requestFocus)
  return useCallback((section: InspectorSection) => {
    setSection(section)
    if (showRightSidebar) requestInspectorFocus()
    else onToggleInspector()
  }, [onToggleInspector, requestInspectorFocus, setSection, showRightSidebar])
}
