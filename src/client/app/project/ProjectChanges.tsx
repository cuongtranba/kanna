import { shortenHomePath } from "#client/lib/pathUtils.ts"
import type { SessionEntry } from "#client/lib/sessionIndex.ts"
import { cn } from "#client/lib/utils.ts"
import { CARD_BOX, TOUCH_HIT_AREA } from "#client/app/ChatPage/detail/cardActions.ts"
import { PROJECT_PLAIN_BUTTON, ProjectHeading } from "#client/app/project/ProjectSessionLinks.tsx"
import { checkoutsOf, type Checkout, type ProjectFileChanges, type SessionFileChange } from "#client/app/project/projectFileChanges.ts"
import { SessionStatus } from "#client/app/project/SessionStatus.tsx"
import { useDiffExcerptStore } from "#client/app/project/useProjectFileChanges.ts"

export interface ProjectChangesProps {
  readonly mainPath: string
  readonly sessions: readonly SessionEntry[]
  readonly homeDir: string
  readonly fileChanges: ProjectFileChanges
  readonly onOpenSession: (chatId: string) => void
  readonly onReviewChanges: (chatId: string) => void
}

const DIFF_LINE_CLASS = "block truncate whitespace-pre p-1 font-mono text-sm leading-[1.45]"

const PATCH_LINE_CLASS = "my-[14px] whitespace-pre-wrap break-words p-[14px] font-mono text-sm leading-[1.45]"

export type DiffExcerptLook = "excerpt" | "patch"

export function DiffExcerptLines({ change, look = "excerpt" }: { readonly change: Pick<SessionFileChange, "key" | "file" | "excerpt">; readonly look?: DiffExcerptLook }) {
  const { excerpt: read, file } = change
  const retry = useDiffExcerptStore((store) => store.retry)
  if (read.status === "failed") {
    return (
      <div data-excerpt-failed className="flex flex-wrap items-center gap-x-3 gap-y-1 rounded-[12px] bg-code-bg p-[14px]">
        <p className="min-w-0 flex-1 break-words text-13 text-destructive-text">Could not load this change.</p>
        <button type="button" className={cn(PROJECT_PLAIN_BUTTON, "max-md:min-h-11")} aria-label={`Retry loading the change to ${file.path}`} onClick={() => retry(change.key)}>
          Retry
        </button>
      </div>
    )
  }
  if (read.status === "loaded" && read.excerpt && look === "patch") {
    const { removed, added } = read.excerpt
    return (
      <>
        {removed !== null ? <pre className={cn(PATCH_LINE_CLASS, "bg-diff-del-bg text-diff-del")}><span aria-hidden>− </span><span className="sr-only">Removed: </span><span>{removed}</span></pre> : null}
        {added !== null ? <pre className={cn(PATCH_LINE_CLASS, "bg-diff-add-bg text-diff-add")}><span aria-hidden>+ </span><span className="sr-only">Added: </span><span>{added}</span></pre> : null}
      </>
    )
  }
  if (read.status === "loaded" && read.excerpt) {
    const { removed, added } = read.excerpt
    return (
      <div className="overflow-hidden rounded-[12px] bg-code-bg p-[14px]">
        {removed !== null ? <code className={cn(DIFF_LINE_CLASS, "text-diff-del")}><span aria-hidden>− </span><span className="sr-only">Removed: </span><span>{removed}</span></code> : null}
        {added !== null ? <code className={cn(DIFF_LINE_CLASS, "text-diff-add")}><span aria-hidden>+ </span><span className="sr-only">Added: </span><span>{added}</span></code> : null}
      </div>
    )
  }
  return (
    <div aria-busy={read.status === "loading"} className="flex flex-wrap gap-x-3 rounded-[12px] bg-code-bg p-[14px] font-mono text-13 tabular-nums">
      <span className="text-diff-add">+{file.additions}</span>
      <span className="text-diff-del">−{file.deletions}</span>
      <span className="text-muted-foreground">{file.changeType}</span>
    </div>
  )
}

function FileChangeCard({ change, onOpenSession }: { readonly change: SessionFileChange; readonly onOpenSession: (chatId: string) => void }) {
  const { entry, file } = change
  return (
    <li data-file-change={file.path} data-session={entry.chatId} className={CARD_BOX}>
      <div className="flex min-w-0 items-center gap-[9px]">
        <strong className="min-w-0 wrap-anywhere text-sm leading-[1.45] font-semibold text-foreground">{file.path}</strong>
        <button type="button" className={cn(PROJECT_PLAIN_BUTTON, "ml-auto", TOUCH_HIT_AREA)} aria-label={`Open session ${entry.title}`} onClick={() => onOpenSession(entry.chatId)}>
          Open session
        </button>
      </div>
      <DiffExcerptLines change={change} />
      <div className="mt-3 flex min-w-0 items-center gap-[9px]">
        <SessionStatus status={entry.status} />
        <small className="min-w-0 truncate text-13 text-muted-foreground">{entry.title}</small>
      </div>
    </li>
  )
}

function CheckoutSection({ checkout, homeDir, onReviewChanges }: { readonly checkout: Checkout; readonly homeDir: string; readonly onReviewChanges: (chatId: string) => void }) {
  return (
    <section data-checkout={checkout.path} aria-label={checkout.label} className={cn(CARD_BOX, "[overflow-wrap:anywhere]")}>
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
              <button type="button" className={cn(PROJECT_PLAIN_BUTTON, "max-md:min-h-11")} aria-label={`Review changes from ${entry.title}`} onClick={() => onReviewChanges(entry.chatId)}>
                Review changes
              </button>
            </li>
          ))}
        </ul>
      )}
    </section>
  )
}

export function ProjectChanges({ mainPath, sessions, homeDir, fileChanges, onOpenSession, onReviewChanges }: ProjectChangesProps) {
  const carded = new Set(fileChanges.cards.map((change) => change.entry.chatId))
  const checkouts = checkoutsOf(mainPath, sessions).filter((checkout) => !(checkout.sessions.length === 1 && carded.has(checkout.sessions[0]?.chatId ?? "")))
  return (
    <div>
      {fileChanges.cards.length > 0 ? (
        <section aria-labelledby="project-file-changes-heading">
          <h2 id="project-file-changes-heading" className="sr-only">Changed files</h2>
          <ul>
            {fileChanges.cards.map((change) => <FileChangeCard key={change.key} change={change} onOpenSession={onOpenSession} />)}
          </ul>
          {fileChanges.overflow.map(({ entry, hiddenCount }) => (
            <div key={entry.chatId} className="flex min-w-0 items-center gap-[9px]">
              <span className="min-w-0 flex-1 truncate text-13 text-muted-foreground">{entry.title}</span>
              <button type="button" className={cn(PROJECT_PLAIN_BUTTON, "tabular-nums max-md:min-h-11")} aria-label={`Review ${hiddenCount} more changed files from ${entry.title}`} onClick={() => onReviewChanges(entry.chatId)}>
                {hiddenCount} more files
              </button>
            </div>
          ))}
        </section>
      ) : null}
      {checkouts.length > 0 ? (
        <section aria-labelledby={fileChanges.cards.length > 0 ? "project-checkouts-heading" : undefined}>
          {fileChanges.cards.length > 0 ? <ProjectHeading id="project-checkouts-heading" title="Other checkouts" /> : null}
          <p className="text-sm leading-[1.65] text-muted-foreground">Changes are reviewed inside a session, against the checkout that session works in. Pick the session whose checkout you want to inspect.</p>
          {checkouts.map((checkout) => <CheckoutSection key={checkout.path} checkout={checkout} homeDir={homeDir} onReviewChanges={onReviewChanges} />)}
        </section>
      ) : null}
    </div>
  )
}
