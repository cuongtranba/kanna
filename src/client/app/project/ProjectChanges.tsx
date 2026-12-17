import { fileNameOfPath, shortenHomePath } from "../../lib/pathUtils"
import type { SessionEntry } from "../../lib/sessionIndex"
import { PROJECT_PLAIN_BUTTON } from "./ProjectSessionLinks"
import { SessionStatus } from "./SessionStatus"

interface Checkout {
  path: string
  label: string
  isMain: boolean
  sessions: SessionEntry[]
}

export function checkoutsOf(mainPath: string, sessions: readonly SessionEntry[]): Checkout[] {
  const byPath = new Map<string, SessionEntry[]>([[mainPath, []]])
  for (const entry of sessions) {
    const path = entry.row.checkoutPath ?? mainPath
    byPath.set(path, [...(byPath.get(path) ?? []), entry])
  }
  return [...byPath.entries()]
    .map(([path, entries]) => ({ path, label: path === mainPath ? "Main checkout" : fileNameOfPath(path), isMain: path === mainPath, sessions: entries }))
    .sort((left, right) => Number(right.isMain) - Number(left.isMain) || left.path.localeCompare(right.path))
}

export interface ProjectChangesProps {
  readonly mainPath: string
  readonly sessions: readonly SessionEntry[]
  readonly homeDir: string
  readonly onReviewChanges: (chatId: string) => void
}

export function ProjectChanges({ mainPath, sessions, homeDir, onReviewChanges }: ProjectChangesProps) {
  return (
    <div>
      <p className="text-sm leading-[1.65] text-muted-foreground">Changes are reviewed inside a session, against the checkout that session works in. Pick the session whose checkout you want to inspect.</p>
      {checkoutsOf(mainPath, sessions).map((checkout) => (
        <section key={checkout.path} data-checkout={checkout.path} aria-label={checkout.label} className="my-[18px] rounded-[14px] border border-card-border p-[17px] [overflow-wrap:anywhere]">
          <div className="flex min-h-9 min-w-0 items-center gap-[9px]">
            <h2 className="min-w-0 truncate text-sm font-semibold text-foreground">{checkout.label}</h2>
            <span className="ml-auto shrink-0 text-13 text-muted-foreground">{checkout.isMain ? "main" : "worktree"}</span>
          </div>
          <div className="rounded-[12px] bg-code-bg p-[14px]">
            <code className="block p-1 font-mono text-13 text-foreground">{shortenHomePath(checkout.path, homeDir)}</code>
          </div>
          {checkout.sessions.length === 0 ? (
            <p className="mt-3 text-15 text-muted-foreground">No session works in this checkout yet.</p>
          ) : (
            <ul className="mt-3 flex flex-col gap-1">
              {checkout.sessions.map((entry) => (
                <li key={entry.chatId} className="flex min-w-0 items-center gap-[9px]">
                  <SessionStatus status={entry.status} />
                  <span className="min-w-0 flex-1 truncate text-13 text-muted-foreground">{entry.title}</span>
                  <button type="button" className={PROJECT_PLAIN_BUTTON} aria-label={`Review changes from ${entry.title}`} onClick={() => onReviewChanges(entry.chatId)}>
                    Review changes
                  </button>
                </li>
              ))}
            </ul>
          )}
        </section>
      ))}
    </div>
  )
}
