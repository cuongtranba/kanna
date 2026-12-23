import type { KeyboardEvent, ReactNode, Ref } from "react"
import { Star } from "lucide-react"
import { StateMarkLabel } from "#client/components/ui/state-mark.tsx"
import { ProjectBadge } from "#client/components/workspace/ProjectBadge.tsx"
import { WorkspaceIcon, type WorkspaceIconName } from "#client/components/workspace/WorkspaceIcon.tsx"
import { usePendingAction } from "#client/stores/pendingActionsStore.ts"
import { openProjectKey } from "#client/components/chat-ui/sidebar/sidebarPendingActions.ts"
import { cn } from "#client/lib/utils.ts"
import { PAGE_SECTION_TITLE_CLASS } from "#client/app/PageHeader.tsx"
import { lastActivityLabel, sessionCountLabel, type DirectoryProject } from "#client/app/projects/directoryProject.ts"

const DIRECTORY_ROW = "flex w-full min-w-0 items-center gap-3.5 rounded-none border-b border-border px-[5px] py-[17px] text-left text-sm leading-[1.45] text-foreground hover:bg-row-hover focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-brand disabled:cursor-default disabled:hover:bg-transparent max-roomy:gap-[9px]"

const ROW_TITLE = "min-w-0 truncate text-15 font-medium max-roomy:text-sm"

const ROW_DETAIL = "block truncate text-13 text-muted-foreground"

export const QUIET_BUTTON = "shrink-0 px-2.5 py-2 text-muted-foreground hover:text-foreground"

export const EMPTY_NOTE = "my-[15px] text-15 leading-[1.65] text-row-meta"

type RowKeyHandler = (event: KeyboardEvent<HTMLElement>) => void

function RowTile({ icon }: { icon: WorkspaceIconName }) {
  return (
    <span aria-hidden className="grid size-9 shrink-0 place-items-center rounded-[11px] bg-chip text-muted-foreground max-roomy:size-[31px]">
      <WorkspaceIcon name={icon} />
    </span>
  )
}

export function DirectorySectionHeading({ id, title, children, headingRef }: { id: string; title: string; children?: ReactNode; headingRef?: Ref<HTMLHeadingElement> }) {
  return (
    <div className="mt-[43px] mb-3.5 flex items-center gap-[9px] max-roomy:mt-[30px]">
      <h2 id={id} ref={headingRef} tabIndex={-1} className={cn(PAGE_SECTION_TITLE_CLASS, "truncate focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand")}>{title}</h2>
      {children ? <span className="ml-auto flex shrink-0 items-center gap-1">{children}</span> : null}
    </div>
  )
}

export function ProjectListRow({ project, description, nowMs, onOpen, onKeyDown }: { project: DirectoryProject; description: string; nowMs: number; onOpen: (projectId: string) => void; onKeyDown: RowKeyHandler }) {
  const { counts } = project.activity
  return (
    <button type="button" data-directory-result={`project:${project.projectId}`} className={DIRECTORY_ROW} onKeyDown={onKeyDown} onClick={() => onOpen(project.projectId)}>
      <ProjectBadge projectId={project.projectId} className="max-roomy:size-[31px]" />
      <span className="grid min-w-0 flex-1 gap-[3px]">
        <span className="flex min-w-0 items-center gap-1.5">
          <strong className="min-w-0 truncate text-15 font-medium max-roomy:text-sm">{project.label}</strong>
          {project.starred ? <Star aria-label="Starred" className="size-3 shrink-0 fill-current text-muted-foreground" /> : null}
          {project.folderMissing ? <StateMarkLabel tone="attention" label="Folder missing" className="shrink-0" /> : null}
        </span>
        <small className={ROW_DETAIL}>{description}</small>
      </span>
      <span data-project-activity className="flex shrink-0 items-center gap-[9px] text-13 tabular-nums text-muted-foreground">
        {counts.needs_you > 0 ? <span className="shrink-0 text-status-waiting">{counts.needs_you} waiting</span> : null}
        {counts.running > 0 ? <span className="shrink-0 text-status-running">{counts.running} running</span> : null}
        <span className="shrink-0 max-gallery:hidden">{sessionCountLabel(counts.all)}</span>
        <span className="w-[65px] shrink-0 text-right max-roomy:hidden">{lastActivityLabel(project.activity, nowMs)}</span>
      </span>
    </button>
  )
}

export function StackRow({ stackId, title, memberLabels, onOpen, onKeyDown }: { stackId: string; title: string; memberLabels: readonly string[]; onOpen: (stackId: string) => void; onKeyDown: RowKeyHandler }) {
  return (
    <button type="button" data-directory-result={`stack:${stackId}`} className={DIRECTORY_ROW} onKeyDown={onKeyDown} onClick={() => onOpen(stackId)}>
      <RowTile icon="layers" />
      <span className="grid min-w-0 flex-1 gap-[3px]">
        <strong className={ROW_TITLE}>{title}</strong>
        <small className={ROW_DETAIL}>{memberLabels.join(", ")}</small>
      </span>
    </button>
  )
}

function discoveredActionLabel(opening: boolean, offline: boolean): string {
  if (opening) return "Opening…"
  if (offline) return "Unavailable while reconnecting"
  return "Open"
}

export function DiscoveredRow({ localPath, title, description, offline, onOpen, onKeyDown }: { localPath: string; title: string; description: string; offline: boolean; onOpen: (localPath: string) => void; onKeyDown: RowKeyHandler }) {
  const opening = usePendingAction(openProjectKey(localPath))
  return (
    <button type="button" data-directory-result={`folder:${localPath}`} className={DIRECTORY_ROW} aria-busy={opening || undefined} disabled={opening || offline} onKeyDown={onKeyDown} onClick={() => onOpen(localPath)}>
      <RowTile icon="folder" />
      <span className="grid min-w-0 flex-1 gap-[3px]">
        <strong className={ROW_TITLE}>{title}</strong>
        <small className={ROW_DETAIL}>{description}</small>
      </span>
      <small className="shrink-0 text-13 text-muted-foreground">{discoveredActionLabel(opening, offline)}</small>
    </button>
  )
}
