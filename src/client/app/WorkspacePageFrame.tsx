import type { ReactNode } from "react"
import { cn } from "#client/lib/utils.ts"
import { WorkspaceHeader, type WorkspaceCrumb } from "#client/components/workspace/WorkspaceHeader.tsx"

const NO_CRUMBS: readonly WorkspaceCrumb[] = []

export interface WorkspacePageFrameProps {
  readonly children: ReactNode
  readonly crumbs?: readonly WorkspaceCrumb[]
  readonly trailing?: ReactNode
  readonly art?: ReactNode
  readonly pinned?: ReactNode
  readonly offline?: boolean
  readonly endPadding?: boolean
}

const PAGE_COLUMN = "relative mx-auto w-[min(850px,86%)] shrink-0 max-wide:w-[91%]"

export function WorkspacePageFrame({ children, crumbs, trailing, art, pinned, offline = false, endPadding = true }: WorkspacePageFrameProps) {
  const notice = offline ? (
    <p role="status" className="mt-4 break-words rounded-[9px] border border-border bg-field px-3 py-2 text-sm text-muted-foreground">
      Reconnecting to Kanna. This is what it last reported, so it may be out of date. Starting sessions and other changes wait until it is back.
    </p>
  ) : null
  return (
    <div className="relative flex min-h-0 flex-1 flex-col overflow-y-auto bg-background leading-[1.45] text-foreground">
      <div data-pinned={pinned ? "" : undefined} className={cn("relative flex shrink-0 flex-col", pinned && "top-0 z-10 bg-background pb-6 tall:sticky")}>
        {art ? <div aria-hidden className="pointer-events-none absolute left-0 top-0 h-[307px] w-full max-roomy:h-[235px]">{art}</div> : null}
        {crumbs || trailing ? <WorkspaceHeader crumbs={crumbs ?? NO_CRUMBS} trailing={trailing} /> : <div aria-hidden className="h-[58px] shrink-0" />}
        {pinned ? <div className={PAGE_COLUMN}>{notice}{pinned}</div> : null}
      </div>
      <article className={cn(PAGE_COLUMN, pinned && "-mt-6", endPadding && "pb-9")}>
        {pinned ? null : notice}
        {children}
      </article>
    </div>
  )
}
