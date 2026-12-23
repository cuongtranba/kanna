import type { ComponentType, ReactNode } from "react"
import { WorkspaceHeader, WorkspaceNavigation, type WorkspaceCrumb, type WorkspaceNavigate } from "#client/components/workspace/WorkspaceHeader.tsx"
import { AUTOMATIONS_PATH, PROJECTS_PATH } from "#client/lib/paneTree/index.ts"
import { cn } from "#client/lib/utils.ts"

export const PAGE_TITLE_CLASS = "m-0 min-w-0 font-display text-39 font-normal leading-[1.17] tracking-[-1.7px] text-foreground wrap-anywhere max-gallery:text-33"

export const PAGE_SECTION_TITLE_CLASS = "min-w-0 truncate text-21 font-semibold leading-[1.45] tracking-[-0.65px] text-foreground"

export const PAGE_ENTITY_TITLE_CLASS = "text-29 font-semibold leading-[1.35] tracking-[-0.9px] text-foreground [overflow-wrap:anywhere]"

export const PAGE_QUIET_CONTROL_CLASS = "gap-1.5 rounded-[9px] px-[10px] py-2 text-sm font-normal text-muted-foreground hover:bg-hover hover:text-foreground"

export const PAGE_PRIMARY_ACTION_CLASS = "shrink-0 px-[15px] py-2.5 leading-[1.45] max-gallery:p-[9px]"

export const PAGE_NOTE_CLASS = "text-sm leading-[1.65] text-muted-foreground"

export const PAGE_ROW_META_CLASS = "block truncate text-13 text-muted-foreground"

export const PAGE_BOX_CLASS = "overflow-hidden rounded-[14px] border border-card-border"

export type CrumbTrail = (navigate: WorkspaceNavigate) => readonly WorkspaceCrumb[]

export function projectsCrumb(navigate: WorkspaceNavigate): WorkspaceCrumb {
  return { label: "Projects", icon: "folder", onSelect: () => navigate(PROJECTS_PATH) }
}

export function automationsCrumb(navigate: WorkspaceNavigate): WorkspaceCrumb {
  return { label: "Automations", icon: "bolt", onSelect: () => navigate(AUTOMATIONS_PATH) }
}

export function PageTopBar({ trail, trailing }: { readonly trail: CrumbTrail; readonly trailing?: ReactNode }) {
  return (
    <WorkspaceNavigation>
      {(navigate) => <WorkspaceHeader crumbs={trail(navigate)} trailing={trailing} />}
    </WorkspaceNavigation>
  )
}

export interface PageTitleRowProps {
  readonly title: string
  readonly meta?: ReactNode
  readonly actions?: ReactNode
  readonly subtitle?: ReactNode
}

export function PageTitleRow({ title, meta, actions, subtitle }: PageTitleRowProps) {
  return (
    <div className="mb-[21px] mt-9 max-gallery:mt-5">
      <div className="flex flex-wrap items-center gap-[9px]">
        <div className="flex min-w-0 items-baseline gap-[9px]">
          <h1 className={cn(PAGE_TITLE_CLASS, "wrap-anywhere")}>{title}</h1>
          {meta === undefined ? null : <span className="shrink-0 text-13 tabular-nums text-muted-foreground">{meta}</span>}
        </div>
        {actions ? <div className="ml-auto flex min-w-0 flex-wrap items-center justify-end gap-[9px]">{actions}</div> : null}
      </div>
      {subtitle ? <p className={cn(PAGE_NOTE_CLASS, "mt-2 max-w-[68ch] break-words")}>{subtitle}</p> : null}
    </div>
  )
}

interface PageHeaderProps {
  narrow?: boolean
  title: string
  subtitle?: string
  icon?: ComponentType<{ className?: string }>
}

export function PageHeader({ narrow = false, title, subtitle, icon: Icon }: PageHeaderProps) {
  return (
    <>
      <WorkspaceHeader crumbs={[{ label: title }]} />
      <div className={cn("w-full px-6", narrow ? "mx-auto mb-10 max-w-2xl text-center" : "mb-10")}>
        <div className={cn("mb-[9px] mt-9 flex min-w-0 items-center gap-[9px] max-gallery:mt-5", narrow && "justify-center")}>
          {Icon ? <Icon className="size-[30px] shrink-0 text-muted-foreground" /> : null}
          <h1 className={cn(PAGE_TITLE_CLASS, "wrap-anywhere")}>{title}</h1>
        </div>
        {subtitle ? <p className={cn(PAGE_NOTE_CLASS, "break-words")}>{subtitle}</p> : null}
      </div>
    </>
  )
}
