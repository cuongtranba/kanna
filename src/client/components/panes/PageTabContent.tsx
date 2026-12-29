import { Suspense, lazy } from "react"
import { isProjectSection, resolvePageRoute, type PageTabTarget } from "#client/lib/paneTree/index.ts"
import { Spinner } from "#client/components/ui/spinner.tsx"

const HomePage = lazy(() => import("#client/app/HomePage.tsx").then((module) => ({ default: module.HomePage })))
const AutomationsPage = lazy(() => import("#client/app/AutomationsPage.tsx").then((module) => ({ default: module.AutomationsPage })))
const ProjectsDirectoryPage = lazy(() => import("#client/app/ProjectsDirectoryPage.tsx").then((module) => ({ default: module.ProjectsDirectoryPage })))
const ProjectPage = lazy(() => import("#client/app/ProjectPage.tsx").then((module) => ({ default: module.ProjectPage })))
const BoardsRoutePage = lazy(() => import("#client/app/BoardsRoutePage.tsx").then((module) => ({ default: module.BoardsRoutePage })))
const SettingsPage = lazy(() => import("#client/app/SettingsPage.tsx").then((module) => ({ default: module.SettingsPage })))
const WorkflowsPage = lazy(() => import("#client/app/WorkflowsPage.tsx").then((module) => ({ default: module.WorkflowsPage })))
const WebhooksPage = lazy(() => import("#client/app/WebhooksPage.tsx").then((module) => ({ default: module.WebhooksPage })))
const InboxPage = lazy(() => import("#client/app/InboxPage.tsx").then((module) => ({ default: module.InboxPage })))
const CronJobsPage = lazy(() => import("#client/app/CronJobsPage.tsx").then((module) => ({ default: module.CronJobsPage })))
const WorldPage = lazy(() => import("#client/app/WorldPage.tsx").then((module) => ({ default: module.WorldPage })))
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
      return <HomePage />
    case "directory":
      return <ProjectsDirectoryPage />
    case "project":
      return <ProjectPage projectId={params.projectId ?? ""} section={isProjectSection(params.section) ? params.section : "overview"} />
    case "automations":
      return <AutomationsPage />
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
      return <BoardsRoutePage projectId={params.projectId ?? ""} />
    case "plugin":
      return <PluginPage pluginId={params.pluginId ?? ""} surfaceId={params.surfaceId ?? ""} />
    case "world":
      return <WorldPage />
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
