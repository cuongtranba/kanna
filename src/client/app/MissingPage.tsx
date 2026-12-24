import { useNavigate } from "react-router-dom"
import { Button } from "#client/components/ui/button.tsx"
import type { WorkspaceCrumb } from "#client/components/workspace/WorkspaceHeader.tsx"
import { HOME_PATH } from "#client/lib/paneTree/index.ts"
import { PAGE_NOTE_CLASS, PAGE_TITLE_CLASS } from "#client/app/PageHeader.tsx"
import { WorkspacePageFrame } from "#client/app/WorkspacePageFrame.tsx"

export interface MissingPageProps {
  readonly crumbs: readonly WorkspaceCrumb[]
  readonly title: string
  readonly note: string
  readonly backLabel: string
  readonly backPath: string
}

export function MissingPage({ crumbs, title, note, backLabel, backPath }: MissingPageProps) {
  const navigate = useNavigate()
  return (
    <WorkspacePageFrame crumbs={crumbs}>
      <div className="mt-9 flex flex-col items-start gap-3 max-gallery:mt-5">
        <h1 className={PAGE_TITLE_CLASS}>{title}</h1>
        <p className={PAGE_NOTE_CLASS}>{note}</p>
        <Button variant="outline" onClick={() => {
          navigate(backPath)
        }}>{backLabel}</Button>
      </div>
    </WorkspacePageFrame>
  )
}

const NOT_FOUND_CRUMBS: readonly WorkspaceCrumb[] = [{ label: "Not found" }]

export function NotFoundPage() {
  return (
    <MissingPage
      crumbs={NOT_FOUND_CRUMBS}
      title="There is no page at this address"
      note="The link may be mistyped or out of date. Your projects and sessions were not changed."
      backLabel="Back to Home"
      backPath={HOME_PATH}
    />
  )
}
