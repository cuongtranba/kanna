import { useMemo, type ComponentType, type ReactNode } from "react"
import {
  Check,
  ChevronRight,
  CodeXml,
  Copy,
  Folder,
  Loader2,
  Monitor,
  Plus,
  SquarePen,
  Terminal,
} from "lucide-react"
import { APP_NAME, APP_VERSION, getCliInvocation } from "#shared/branding.ts"
import { PROD_SERVER_PORT } from "#shared/ports.ts"
import type { LocalProjectsSnapshot } from "#shared/types.ts"
import type { SocketStatus } from "#client/app/socket.ts"
import { PageHeader } from "#client/app/PageHeader.tsx"
import { fileNameOfPath } from "#client/lib/pathUtils.ts"
import { cn } from "#client/lib/utils.ts"
import { NewProjectModal } from "#client/components/NewProjectModal.tsx"
import { Button } from "#client/components/ui/button.tsx"
import { Tooltip, TooltipContent, TooltipTrigger } from "#client/components/ui/tooltip.tsx"
import { useCopyFeedback } from "#client/stores/copyFeedbackStore.ts"
import { runDetached } from "#client/lib/runDetached.ts"
import type { ProjectRequest } from "#client/lib/projectRequest.ts"
import { runPendingAction, usePendingAction } from "#client/stores/pendingActionsStore.ts"
import { CREATE_PROJECT_KEY, openProjectKey } from "#client/components/chat-ui/sidebar/sidebarPendingActions.ts"

interface LocalDevProps {
  connectionStatus: SocketStatus
  ready: boolean
  snapshot: LocalProjectsSnapshot | null
  startingLocalPath: string | null
  commandError: string | null
  newProjectOpen: boolean
  onNewProjectOpenChange: (open: boolean) => void
  onOpenProject: (localPath: string) => Promise<void>
  onCreateProject: (project: ProjectRequest) => Promise<void>
}

function CopyButton({ text }: { text: string }) {
  const { copied, copy } = useCopyFeedback()

  return (
    <Button
      variant="ghost"
      size="icon-mobile"
      aria-label={copied ? "Copied" : "Copy to clipboard"}
      className="text-muted-foreground hover:text-foreground"
      onClick={() => runDetached("copy command", copy(text))}
    >
      {copied ? <Check className="h-4 w-4 text-success-text" /> : <Copy className="h-4 w-4" />}
    </Button>
  )
}

function CodeBlock({ children }: { children: string }) {
  return (
    <div className="grid grid-cols-[1fr_auto] items-center group bg-background border border-border text-foreground rounded-xl p-1.5 pl-3 font-mono text-sm">
      <pre className="inline-flex items-center gap-2 overflow-x-auto">
        <ChevronRight className="inline h-4 w-4 opacity-40" />
        <code>{children}</code>
      </pre>
      <CopyButton text={children} />
    </div>
  )
}

function InfoCard({ children }: { children: ReactNode }) {
  return <div className="bg-card border border-border rounded-2xl p-4">{children}</div>
}

function SectionHeader({ children }: { children: ReactNode }) {
  return (
    <h2 className="text-13 font-medium text-muted-foreground tracking-wider mb-3">
      {children}
    </h2>
  )
}

function HowItWorksItem({
  icon: Icon,
  title,
  subtitle,
  iconClassName,
}: {
  icon: ComponentType<{ className?: string }>
  title: string
  subtitle: string
  iconClassName?: string
}) {
  return (
    <div className="flex flex-col items-start gap-1.5 min-w-0">
      <Icon className={iconClassName || "h-5 w-5 text-muted-foreground"} />
      <span className="text-sm font-medium text-foreground">{title}</span>
      <span className="text-xs text-muted-foreground leading-tight">{subtitle}</span>
    </div>
  )
}

function HowItWorksConnector() {
  return (
    <div aria-hidden className="mt-5 h-px w-6 shrink-0 bg-border" />
  )
}

function Step({
  number,
  title,
  children,
}: {
  number: number
  title: string
  children: ReactNode
}) {
  return (
    <div className="flex gap-4">
      <div className="flex-1 min-w-0">
        <div className="grid grid-cols-[auto_1fr] items-baseline gap-3">
          <div className="flex-shrink-0 flex items-center justify-center font-medium text-logo">{number}.</div>
          <h3 className="font-medium text-foreground mb-2">{title}</h3>
        </div>
        <div className="text-muted-foreground text-sm space-y-3">{children}</div>
      </div>
    </div>
  )
}

function ProjectCard({
  localPath,
  starting,
  onOpenProject,
}: {
  localPath: string
  starting: boolean
  onOpenProject: (localPath: string) => Promise<void>
}) {
  const loading = usePendingAction(openProjectKey(localPath)) || starting
  return (
    <Tooltip>
      <TooltipTrigger asChild>
        <button
          className={cn(
            "border border-border hover:border-primary/30 group rounded-lg bg-card px-4 py-3 flex items-center gap-3 w-full text-left hover:bg-muted/50 transition-colors",
            loading && "opacity-50 cursor-not-allowed"
          )}
          disabled={loading}
          aria-busy={loading || undefined}
          onClick={() => runPendingAction(openProjectKey(localPath), () => onOpenProject(localPath))}
        >
          <Folder className="h-4 w-4 text-muted-foreground flex-shrink-0" />
          <span className="font-medium text-foreground truncate flex-1">
            {fileNameOfPath(localPath)}
          </span>
          {loading ? (
            <Loader2 className="h-4 w-4 text-muted-foreground group-hover:text-primary animate-spin flex-shrink-0" />
          ) : (
            <SquarePen className="h-4 w-4 text-muted-foreground opacity-0 group-hover:opacity-100 transition-opacity flex-shrink-0" />
          )}
        </button>
      </TooltipTrigger>
      <TooltipContent>
        <p>{localPath}</p>
      </TooltipContent>
    </Tooltip>
  )
}

export function LocalDev({
  connectionStatus,
  ready,
  snapshot,
  startingLocalPath,
  commandError,
  newProjectOpen,
  onNewProjectOpenChange,
  onOpenProject,
  onCreateProject,
}: LocalDevProps) {
  const projects = useMemo(() => snapshot?.projects ?? [], [snapshot?.projects])
  const isConnecting = connectionStatus === "connecting" || !ready
  const isConnected = connectionStatus === "connected" && ready
  const creatingProject = usePendingAction(CREATE_PROJECT_KEY)

  return (
    <div className="flex-1 flex flex-col min-w-0 bg-background overflow-y-auto">
      {!isConnected ? (
        <>
          <PageHeader
            narrow
            icon={CodeXml}
            title={isConnecting ? `Connecting ${APP_NAME}` : `Connect ${APP_NAME}`}
            subtitle={isConnecting
              ? `${APP_NAME} is starting up and loading your local projects.`
              : `Run ${APP_NAME} directly on your machine with full access to your local files and agent project history.`}
          />
          <div className="max-w-2xl w-full mx-auto pb-12 px-6">
            <SectionHeader>Status</SectionHeader>
            <div className="mb-8">
              <InfoCard>
                <div className="flex items-center gap-3">
                  <Loader2 className="h-4 w-4 text-muted-foreground animate-spin" />
                  <span className="text-sm text-muted-foreground">
                    {isConnecting ? (
                      `Connecting to your local ${APP_NAME} server...`
                    ) : (
                      <>
                        Not connected. Run <code className="bg-background border border-border rounded-md mx-0.5 p-1 font-mono text-xs text-foreground">{getCliInvocation()}</code> from any terminal on this machine.
                      </>
                    )}
                  </span>
                </div>
              </InfoCard>
            </div>

            {!isConnecting ? (
              <div className="mb-10">
              <SectionHeader>How it works</SectionHeader>
              <InfoCard>
                <div className="flex items-start gap-4 py-2 px-2">
                  <HowItWorksItem icon={Terminal} title={`${APP_NAME} CLI`} subtitle="On your machine" />
                  <HowItWorksConnector />
                  <HowItWorksItem icon={Monitor} title={`${APP_NAME} server`} subtitle="Local WebSocket" />
                  <HowItWorksConnector />
                  <HowItWorksItem icon={CodeXml} title={`${APP_NAME} UI`} subtitle="Project sessions" />
                </div>
              </InfoCard>
              </div>
            ) : null}

            {!isConnecting ? (
              <div className="mb-10">
              <SectionHeader>Setup</SectionHeader>
              <InfoCard>
                <div className="space-y-4">
                  <Step number={1} title={`Start ${APP_NAME}`}>
                    <p>Run this command in your terminal:</p>
                    <CodeBlock>{getCliInvocation()}</CodeBlock>
                  </Step>

                  <Step number={2} title="Open the local UI">
                    <p>{APP_NAME} serves the app locally and opens the Local projects page in an app-style browser window.</p>
                    <CodeBlock>{`http://localhost:${PROD_SERVER_PORT}/local`}</CodeBlock>
                  </Step>

                  <div className="mt-8">
                    <h3 className="text-sm font-medium text-muted-foreground tracking-wider mb-4">Notes</h3>
                    <div className="space-y-3 text-sm">
                      <div className="flex gap-4">
                        <code className="font-mono text-foreground whitespace-nowrap">{getCliInvocation("").trim()}</code>
                        <span className="text-muted-foreground">Start in the current directory</span>
                      </div>
                      <div className="flex gap-4">
                        <code className="font-mono text-foreground whitespace-nowrap">{getCliInvocation("--no-open")}</code>
                        <span className="text-muted-foreground">Start the server without opening the browser</span>
                      </div>
                    </div>
                  </div>
                </div>
              </InfoCard>
              </div>
            ) : null}
          </div>
        </>
      ) : (
        <>
          <PageHeader
            title={snapshot?.machine.displayName ?? "Local projects"}
            subtitle={`${APP_NAME} is connected, choose a project below to get started.`}
          />

          <div className="w-full px-6 mb-10">
            <div className="flex items-baseline justify-between mb-3">
              <h2 className="text-13 font-medium text-muted-foreground tracking-wider">Projects</h2>
              <Button variant="default" size="sm" pending={creatingProject} onClick={() => onNewProjectOpenChange(true)}>
                {creatingProject ? null : <Plus className="h-4 w-4 mr-1.5" />}
                Add project
              </Button>
            </div>
            {projects.length > 0 ? (
              <div className="grid gap-2 [grid-template-columns:repeat(auto-fill,minmax(min(260px,100%),1fr))]">
                {projects.map((project) => (
                  <ProjectCard
                    key={project.localPath}
                    localPath={project.localPath}
                    starting={startingLocalPath === project.localPath}
                    onOpenProject={onOpenProject}
                  />
                ))}
              </div>
            ) : (
              <InfoCard>
                <p className="text-sm text-muted-foreground">
                  No local projects discovered yet. Open one with Claude or Codex, or create a new project here.
                </p>
              </InfoCard>
            )}
            {commandError ? (
              <div className="text-sm text-destructive border border-destructive/20 bg-destructive/5 rounded-xl px-4 py-3 mt-4">
                {commandError}
              </div>
            ) : null}
          </div>
        </>
      )}

      <NewProjectModal
        open={newProjectOpen}
        onOpenChange={onNewProjectOpenChange}
        onConfirm={(project) => {
          runPendingAction(CREATE_PROJECT_KEY, () => onCreateProject(project))
        }}
      />

      <div className="py-4 text-center">
        <span className="text-xs text-muted-foreground/50">v{APP_VERSION}</span>
      </div>
    </div>
  )
}
