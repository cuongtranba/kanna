import { useCallback, useMemo } from "react"
import { Archive, ArrowLeft, ChevronDown, ChevronUp, ExternalLink, Mail, MailOpen } from "lucide-react"
import { Link } from "react-router-dom"
import type { InboxThread } from "#shared/inbox/types.ts"
import { Button } from "#client/components/ui/button.tsx"
import { StateMarkLabel } from "#client/components/ui/state-mark.tsx"
import { isSnoozable } from "#shared/inbox/policy.ts"
import { archiveActionKey, archiveInboxThreads, readActionKey, toggleInboxThreadUnread } from "#client/lib/inboxActions.ts"
import { threadStateDisplay } from "#client/lib/inboxPresentation.ts"
import { chatPath } from "#client/lib/paneTree/index.ts"
import { usePendingAction } from "#client/stores/pendingActionsStore.ts"
import { InboxAutonomyControls } from "#client/app/InboxAutonomyControls.tsx"
import { InboxAvatar } from "#client/app/InboxAvatar.tsx"
import { InboxShortcutHint } from "#client/app/InboxShortcutHint.tsx"
import { InboxSnoozedNotice } from "#client/app/InboxSnoozedNotice.tsx"
import { InboxSnoozeMenu } from "#client/app/InboxSnoozeMenu.tsx"
import { useOptionalKannaSocket } from "#client/app/KannaSocketProvider.tsx"

export interface InboxDetailHeaderProps {
  thread: InboxThread
  prevId: string | null
  nextId: string | null
  onOpenThread: (threadId: string) => void
  onBack: () => void
  onArchived: () => void
  onSnoozed: () => void
}

export function InboxDetailHeader({ thread, prevId, nextId, onOpenThread, onBack, onArchived, onSnoozed }: InboxDetailHeaderProps) {
  const socket = useOptionalKannaSocket()
  const display = threadStateDisplay(thread)
  const threadId = thread.id
  const snoozeIds = useMemo(() => [thread.id], [thread.id])
  const archiving = usePendingAction(archiveActionKey([threadId]))
  const togglingRead = usePendingAction(readActionKey([threadId], thread.unread))
  const { unread } = thread

  const handleArchive = useCallback(() => archiveInboxThreads(socket, [threadId], onArchived), [onArchived, socket, threadId])
  const handleToggleUnread = useCallback(() => toggleInboxThreadUnread(socket, { id: threadId, unread }), [socket, threadId, unread])
  const handlePrev = useCallback(() => {
    if (prevId !== null) onOpenThread(prevId)
  }, [onOpenThread, prevId])
  const handleNext = useCallback(() => {
    if (nextId !== null) onOpenThread(nextId)
  }, [nextId, onOpenThread])

  return (
    <header className="shrink-0 space-y-2 border-b border-border bg-background px-4 py-3">
      <div className="mx-auto flex w-full max-w-[720px] items-center gap-2 max-md:flex-wrap">
        <Button variant="ghost" size="sm" className="-ml-2 md:hidden" onClick={onBack}>
          <ArrowLeft className="mr-1 h-4 w-4" aria-hidden="true" />
          Inbox
        </Button>
        <InboxAvatar name={thread.sender} className="max-md:hidden" />
        <div className="min-w-0 flex-1 max-md:basis-32">
          <h2 className="truncate text-sm font-semibold text-foreground">{thread.sender}</h2>
          <div className="flex flex-wrap items-center gap-x-3 gap-y-0.5 text-xs text-muted-foreground">
            <span className="truncate">{thread.sourceName}</span>
            <StateMarkLabel tone={display.tone} label={display.label} />
            {thread.chatId === undefined ? null : (
              <Link
                to={chatPath(thread.chatId)}
                className="inline-flex items-center gap-1 text-foreground underline-offset-4 hover:underline"
              >
                Open session
                <ExternalLink className="h-3 w-3" aria-hidden="true" />
              </Link>
            )}
          </div>
        </div>
        <InboxShortcutHint label="Previous thread" action="inboxPrevThread">
          <Button variant="ghost" size="icon-sm" aria-label="Previous thread" disabled={prevId === null} onClick={handlePrev}>
            <ChevronUp className="h-4 w-4" aria-hidden="true" />
          </Button>
        </InboxShortcutHint>
        <InboxShortcutHint label="Next thread" action="inboxNextThread">
          <Button variant="ghost" size="icon-sm" aria-label="Next thread" disabled={nextId === null} onClick={handleNext}>
            <ChevronDown className="h-4 w-4" aria-hidden="true" />
          </Button>
        </InboxShortcutHint>
        <InboxShortcutHint label={unread ? "Mark read" : "Mark unread"} action="inboxToggleUnread">
          <Button variant="ghost" size="sm" pending={togglingRead} onClick={handleToggleUnread}>
            {unread ? <MailOpen className="h-4 w-4 md:mr-1.5" aria-hidden="true" /> : <Mail className="h-4 w-4 md:mr-1.5" aria-hidden="true" />}
            <span className="max-md:sr-only">{unread ? "Mark read" : "Mark unread"}</span>
          </Button>
        </InboxShortcutHint>
        {isSnoozable(thread) ? <InboxSnoozeMenu menu="detail" threadIds={snoozeIds} onSnoozed={onSnoozed} /> : null}
        <InboxShortcutHint label="Archive" action="inboxArchiveThread">
          <Button
            variant="secondary"
            size="sm"
            disabled={thread.state === "archived"}
            pending={archiving}
            onClick={handleArchive}
          >
            <Archive className="h-4 w-4 md:mr-1.5" aria-hidden="true" />
            <span className="max-md:sr-only">Archive</span>
          </Button>
        </InboxShortcutHint>
      </div>
      {thread.snoozedUntil === undefined ? null : <InboxSnoozedNotice threadId={threadId} until={thread.snoozedUntil} />}
      <div className="mx-auto w-full max-w-[720px] empty:hidden">
        <InboxAutonomyControls thread={thread} />
      </div>
    </header>
  )
}
