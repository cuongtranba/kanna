import type { KeyboardEvent } from "react"
import { Star } from "lucide-react"
import { StateMarkLabel } from "../../components/ui/state-mark"
import { LandscapeCanvas } from "../../components/workspace/LandscapeCanvas"
import { ProjectBadge, useProjectTone } from "../../components/workspace/ProjectBadge"
import { projectScenerySeed, SCENERY_SCALE } from "../../lib/landscape"
import { cn } from "../../lib/utils"
import { lastActivityLabel, sessionCountLabel, type DirectoryProject } from "./directoryProject"

const SCENERY_HUE: readonly string[] = ["", "hue-rotate-264", "hue-rotate-153", "hue-rotate-309"]

export interface ProjectCardProps {
  project: DirectoryProject
  description: string
  nowMs: number
  onOpen: (projectId: string) => void
  onKeyDown: (event: KeyboardEvent<HTMLElement>) => void
}

export function ProjectCard({ project, description, nowMs, onOpen, onKeyDown }: ProjectCardProps) {
  const tone = useProjectTone(project.projectId)
  const { counts } = project.activity
  return (
    <button
      type="button"
      data-directory-result={`project:${project.projectId}`}
      onKeyDown={onKeyDown}
      onClick={() => onOpen(project.projectId)}
      className="block w-full min-w-0 overflow-hidden rounded-[17px] border border-card-border bg-card p-0 text-left text-sm leading-[1.45] text-foreground shadow-card hover:border-card-border-hover hover:bg-card hover:shadow-card-hover focus-visible:outline-2 focus-visible:outline-brand"
    >
      <LandscapeCanvas
        seed={projectScenerySeed(tone)}
        scale={SCENERY_SCALE}
        className={cn("h-[97px] w-full bg-scenery-bg object-cover object-[70%_48%] max-gallery:h-[74px]", SCENERY_HUE[tone])}
      />
      <span className="block px-[19px] pb-[17px]">
        <ProjectBadge projectId={project.projectId} className="relative -mt-[22px] size-[45px] rounded-[14px] border-[3px] border-card" />
        <span className="mt-2.5 mb-1 flex min-w-0 items-center gap-1.5 text-21 font-semibold tracking-[-0.65px]">
          <span className="min-w-0 truncate">{project.label}</span>
          {project.starred ? <Star aria-label="Starred" className="size-3.5 shrink-0 fill-current text-muted-foreground" /> : null}
        </span>
        <small className="block truncate text-13 text-muted-foreground">{description}</small>
        <span data-project-activity className="mt-[18px] flex flex-wrap items-center gap-[15px] border-t border-border pt-[15px] max-gallery:gap-2.5">
          <small className="shrink-0 text-13 tabular-nums text-muted-foreground">{sessionCountLabel(counts.all)}</small>
          {counts.needs_you > 0 ? <span className="shrink-0 tabular-nums text-status-waiting">{counts.needs_you} waiting</span> : null}
          {counts.running > 0 ? <span className="shrink-0 tabular-nums text-status-running">{counts.running} running</span> : null}
          {project.folderMissing ? <StateMarkLabel tone="attention" label="Folder missing" className="shrink-0" /> : null}
          <small className="ml-auto shrink-0 text-13 tabular-nums text-muted-foreground">{lastActivityLabel(project.activity, nowMs)}</small>
        </span>
      </span>
    </button>
  )
}
