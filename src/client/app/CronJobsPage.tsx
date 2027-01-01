import { useMemo } from "react"
import { Link } from "react-router-dom"
import { ExternalLink } from "lucide-react"
import { useCronJobsStore } from "#client/stores/cronJobsStore.ts"
import type { CronJobsGlobalRow } from "#shared/cron/types.ts"
import { WorkspaceNavigation, type WorkspaceNavigate, type WorkspaceCrumb } from "#client/components/workspace/WorkspaceHeader.tsx"
import { fileNameOfPath } from "#client/lib/pathUtils.ts"
import { cronJobCountLabel } from "#client/lib/statusLabel.ts"
import { CRON_EXAMPLE_COMMAND } from "#shared/cron/parse-command.ts"
import { CronJobRow } from "#client/app/CronJobRow.tsx"
import { chatPath } from "#client/lib/paneTree/index.ts"
import { PAGE_BOX_CLASS, PageTitleRow, automationsCrumb } from "#client/app/PageHeader.tsx"
import { EMPTY_NOTE } from "#client/app/projects/directoryRows.tsx"
import { WorkspacePageFrame } from "#client/app/WorkspacePageFrame.tsx"

function cronCrumbs(navigate: WorkspaceNavigate): readonly WorkspaceCrumb[] {
  return [automationsCrumb(navigate), { label: "Cron jobs" }]
}

export function CronJobsPage() {
  const rows = useCronJobsStore((s) => s.rows)

  const groups = useMemo(() => {
    const byProject = new Map<string, { projectPath: string; rows: CronJobsGlobalRow[] }>()
    for (const row of rows) {
      const group = byProject.get(row.projectId) ?? { projectPath: row.projectPath, rows: [] }
      group.rows.push(row)
      byProject.set(row.projectId, group)
    }
    return [...byProject.values()]
  }, [rows])

  const countLabel = useMemo(() => cronJobCountLabel(rows.map((row) => row.job)), [rows])

  return (
    <WorkspaceNavigation>
      {(navigate) => (
        <WorkspacePageFrame crumbs={cronCrumbs(navigate)}>
          <PageTitleRow title="Cron jobs" meta={countLabel} />
          {rows.length === 0 ? (
            <div className={EMPTY_NOTE}>
              <p>No scheduled jobs yet. To add one, type a line like this in any session:</p>
              <p className="my-2.5 min-w-0">
                <code data-cron-example className="inline-block max-w-full break-words rounded-[7px] bg-muted px-2.5 py-1.5 font-mono text-13 text-foreground">{CRON_EXAMPLE_COMMAND}</code>
              </p>
              <p>
                <code className="font-mono text-13">inline</code> runs the job in that session each time.{" "}
                <code className="font-mono text-13">spawn</code> starts a new session for every run.
              </p>
            </div>
          ) : (
            <div className="flex flex-col gap-[18px]">
              {groups.map((group) => (
                <div key={group.projectPath} className={PAGE_BOX_CLASS}>
                  <h2 className="flex min-w-0 items-baseline gap-[9px] border-b border-border px-[17px] py-3 text-sm font-semibold text-foreground">
                    <span className="shrink-0">{fileNameOfPath(group.projectPath)}</span>
                    <span className="min-w-0 truncate font-mono text-xs font-normal text-muted-foreground">{group.projectPath}</span>
                  </h2>
                  <div>
                    {group.rows.map((row, index) => (
                      <CronJobRow
                        key={`${row.chatId} ${row.job.jobId}`}
                        job={row.job}
                        chatId={row.chatId}
                        divider={index < group.rows.length - 1}
                        trailing={
                          <Link
                            to={chatPath(row.chatId)}
                            className="inline-flex items-center gap-1 text-brand hover:underline"
                          >
                            <ExternalLink className="h-3 w-3" aria-hidden="true" />
                            {row.chatTitle || "Open session"}
                          </Link>
                        }
                      />
                    ))}
                  </div>
                </div>
              ))}
            </div>
          )}
        </WorkspacePageFrame>
      )}
    </WorkspaceNavigation>
  )
}
