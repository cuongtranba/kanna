import { useMemo } from "react"
import { domAdapter } from "#client/adapters/dom.adapter.ts"
import { projectOptions } from "#client/lib/sessionIndex.ts"
import type { CommandPort } from "#client/ports/commandPort.ts"
import type { DomPort } from "#client/ports/domPort.ts"
import { useMemorySectionStore } from "#client/stores/memorySectionStore.ts"
import { MemoryNotesSection } from "#client/app/MemoryNotesSection.tsx"
import { MemorySettingsRows } from "#client/app/MemorySettingsRows.tsx"
import type { KannaState } from "#client/app/useKannaState.ts"

type MemoryBranchState = Pick<KannaState, "handleWriteAppSettings" | "sidebarData" | "localProjects"> & { socket: CommandPort }

export function MemorySettingsBranch({ state, dom = domAdapter }: { state: MemoryBranchState; dom?: DomPort }) {
  const { sidebarData, localProjects, socket } = state
  const noteOpen = useMemorySectionStore((section) => section.viewing !== null)
  const projects = useMemo(() => projectOptions(sidebarData, localProjects), [sidebarData, localProjects])
  return (
    <>
      {noteOpen ? null : <MemorySettingsRows state={state} />}
      <MemoryNotesSection socket={socket} projects={projects} dom={dom} />
    </>
  )
}
