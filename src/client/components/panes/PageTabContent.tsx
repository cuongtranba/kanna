import { Suspense, lazy } from "react"
import { resolvePageRoute, type PageTabTarget } from "#client/lib/paneTree/index.ts"
import { Spinner } from "#client/components/ui/spinner.tsx"

const LocalProjectsPage = lazy(() => import("#client/app/LocalProjectsPage.tsx").then((module) => ({ default: module.LocalProjectsPage })))
const BoardsRoutePage = lazy(() => import("#client/app/BoardsRoutePage.tsx").then((module) => ({ default: module.BoardsRoutePage })))
const StackBoardsRoutePage = lazy(() => import("#client/app/StackBoardsRoutePage.tsx").then((module) => ({ default: module.StackBoardsRoutePage })))
const SettingsPage = lazy(() => import("#client/app/SettingsPage.tsx").then((module) => ({ default: module.SettingsPage })))
const WorkflowsPage = lazy(() => import("#client/app/WorkflowsPage.tsx").then((module) => ({ default: module.WorkflowsPage })))
const WebhooksPage = lazy(() => import("#client/app/WebhooksPage.tsx").then((module) => ({ default: module.WebhooksPage })))
const InboxPage = lazy(() => import("#client/app/InboxPage.tsx").then((module) => ({ default: module.InboxPage })))
const CronJobsPage = lazy(() => import("#client/app/CronJobsPage.tsx").then((module) => ({ default: module.CronJobsPage })))
const PluginPage = lazy(() => import("#client/app/PluginPage.tsx").then((module) => ({ default: module.PluginPage })))

function PageTabFallback() {
  return (
    <div role="status" aria-label="Loading page" className="flex min-h-0 flex-1 items-center justify-center text-muted-foreground">
      <Spinner className="size-5" />
    </div>
  )
}

function PageBody({ target }: { target: PageTabTarget }) {
  const params = resolvePageRoute(target.path)?.params ?? {}
  switch (target.page) {
    case "projects":
      return <LocalProjectsPage />
    case "settings":
      return <SettingsPage sectionId={params.sectionId} />
    case "cron":
      return <CronJobsPage />
    case "webhooks":
      return <WebhooksPage />
    case "inbox":
      return <InboxPage threadId={params.threadId ?? null} />
    case "workflows":
      return <WorkflowsPage chatId={params.chatId} />
    case "boards":
      return params.stackId ? (
        <StackBoardsRoutePage stackId={params.stackId} />
      ) : (
        <BoardsRoutePage projectId={params.projectId ?? ""} />
      )
    case "plugin":
      return <PluginPage pluginId={params.pluginId ?? ""} surfaceId={params.surfaceId ?? ""} />
  }
}

export function PageTabContent({ target }: { target: PageTabTarget }) {
  return (
    <div className="relative flex min-h-0 min-w-0 flex-1 flex-col">
      <Suspense fallback={<PageTabFallback />}>
        <PageBody target={target} />
      </Suspense>
    </div>
  )
}
