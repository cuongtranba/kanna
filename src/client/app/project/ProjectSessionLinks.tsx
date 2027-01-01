import type { ReactNode } from "react"
import { ShieldAlert, TriangleAlert } from "lucide-react"
import type { SessionEntry } from "#client/lib/sessionIndex.ts"
import { formatAgoLabel } from "#client/lib/formatters.ts"
import { cn } from "#client/lib/utils.ts"
import { PAGE_SECTION_TITLE_CLASS } from "#client/app/PageHeader.tsx"
import { ChatSessionStatus } from "#client/app/project/SessionStatus.tsx"

export const PROJECT_LINK_ROW = "flex w-fit min-w-0 max-w-full items-center gap-[9px] rounded-[9px] px-[10px] py-2 text-left text-sm leading-[1.45] text-foreground transition-colors hover:bg-hover focus-visible:outline-2 focus-visible:outline-brand motion-reduce:transition-none"

export const PROJECT_PLAIN_BUTTON = "flex shrink-0 items-center gap-[9px] rounded-[9px] px-[10px] py-2 text-sm leading-[1.45] text-foreground transition-colors hover:bg-hover focus-visible:outline-2 focus-visible:outline-brand motion-reduce:transition-none"

export function ProjectHeading({ id, title, action }: { readonly id: string; readonly title: string; readonly action?: ReactNode }) {
  return (
    <div className="mb-[14px] mt-[25px] flex min-w-0 items-center gap-[9px]">
      <h2 id={id} className={cn(PAGE_SECTION_TITLE_CLASS, "truncate")}>{title}</h2>
      {action ? <span className="ml-auto flex shrink-0">{action}</span> : null}
    </div>
  )
}

function ProjectSessionLink({ entry, nowMs, onOpen }: { readonly entry: SessionEntry; readonly nowMs: number; readonly onOpen: (chatId: string) => void }) {
  const age = formatAgoLabel(entry.activityAt, nowMs)
  return (
    <button type="button" data-session-row={entry.chatId} onClick={() => onOpen(entry.chatId)} className={cn(PROJECT_LINK_ROW, "gap-[18px] hover:status-on-hover max-roomy:w-full")}>
      <span className="block min-w-0 max-roomy:flex-1">
        <span className="flex min-w-0 items-center gap-1.5">
          <span className={cn("min-w-0 truncate max-roomy:whitespace-normal", entry.unread ? "font-semibold" : "")}><span className="max-roomy:line-clamp-2 max-roomy:[overflow-wrap:anywhere]">{entry.title}</span></span>
          {entry.duplicateTag ? <span className="shrink-0 font-mono text-xs text-muted-foreground">{entry.duplicateTag}</span> : null}
          {entry.unread ? <span className="sr-only">Unread</span> : null}
          {entry.row.hasPolicyOverride ? <ShieldAlert aria-label="Permission override active" className="size-3 shrink-0 text-warning-text" /> : null}
          {entry.row.hasProblem ? <TriangleAlert aria-label="Has a problem" className="size-3 shrink-0 text-warning-text" /> : null}
        </span>
        {age ? <span className="block truncate text-13 tabular-nums text-muted-foreground">{age}</span> : null}
      </span>
      <ChatSessionStatus chatId={entry.chatId} status={entry.status} />
    </button>
  )
}

export function ProjectSessionLinks({ entries, nowMs, onOpen }: { readonly entries: readonly SessionEntry[]; readonly nowMs: number; readonly onOpen: (chatId: string) => void }) {
  return (
    <ul className="flex flex-col">
      {entries.map((entry) => (
        <li key={entry.chatId} className="flex min-w-0">
          <ProjectSessionLink entry={entry} nowMs={nowMs} onOpen={onOpen} />
        </li>
      ))}
    </ul>
  )
}
