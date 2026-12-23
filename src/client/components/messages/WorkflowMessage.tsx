import { GitBranch } from "lucide-react"
import { WorkflowStatusPill } from "#client/components/ui/status-pill.tsx"
import type { WorkflowRunSummary } from "#shared/workflow-types.ts"

interface Props {
  name?: string
  description?: string
  run?: WorkflowRunSummary
}

function StartedPill() {
  return (
    <span className="inline-flex shrink-0 items-center gap-1 rounded-full bg-chip px-2 py-0.5 text-xs text-muted-foreground">
      started…
    </span>
  )
}

export function WorkflowMessage({ name, description, run }: Props) {
  const displayName = name ?? "Workflow"

  return (
    <div className="flex items-center gap-2 min-w-0">
      <GitBranch aria-hidden strokeWidth={1.7} className="size-4 shrink-0 text-muted-foreground" />
      <div className="flex min-w-0 flex-1 items-center gap-2 overflow-hidden">
        <span className="truncate text-sm text-footer-text">{displayName}</span>
        {description && (
          <span className="min-w-0 truncate text-13 text-muted-foreground">{description}</span>
        )}
        {run ? (
          <>
            <WorkflowStatusPill status={run.status} />
            {run.agentCount != null && run.agentCount > 0 && (
              <span className="shrink-0 text-13 tabular-nums text-muted-foreground">{run.agentCount} agents</span>
            )}
          </>
        ) : (
          <StartedPill />
        )}
      </div>
    </div>
  )
}
