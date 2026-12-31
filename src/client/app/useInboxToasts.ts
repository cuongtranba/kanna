import { useEffect, useRef } from "react"
import { useLocation, useNavigate } from "react-router-dom"
import { raisesNotification } from "#shared/inbox/policy.ts"
import type { InboxThread } from "#shared/inbox/types.ts"
import { sonnerNoticePort, type NoticePort } from "#client/lib/notice.tsx"
import { selectInboxThreads, selectSnapshotAt, useInboxStore } from "#client/stores/inboxStore.ts"

export const MAX_INBOX_TOASTS = 3

function needsYouIds(threads: readonly InboxThread[]): Set<string> {
  return new Set(threads.filter(raisesNotification).map((thread) => thread.id))
}

export function newlyNeedingYou(
  previous: ReadonlySet<string>,
  threads: readonly InboxThread[],
): InboxThread[] {
  return threads.filter((thread) => raisesNotification(thread) && !previous.has(thread.id))
}

export function useInboxToasts(port: NoticePort = sonnerNoticePort): void {
  const threads = useInboxStore(selectInboxThreads)
  const snapshotAt = useInboxStore(selectSnapshotAt)
  const { pathname } = useLocation()
  const navigate = useNavigate()
  const knownRef = useRef<ReadonlySet<string> | null>(null)

  useEffect(() => {
    if (snapshotAt === 0) return
    const previous = knownRef.current
    knownRef.current = needsYouIds(threads)
    if (previous === null || pathname.startsWith("/inbox")) return
    const fresh = newlyNeedingYou(previous, threads)
    for (const thread of fresh.slice(0, MAX_INBOX_TOASTS)) {
      port.show({
        tone: "info",
        title: `${thread.sender} needs you`,
        description: thread.report?.summary.trim() || thread.sourceName,
        action: {
          label: "Open",
          onSelect: () => {
            navigate(`/inbox/${thread.id}`)
          },
        },
      })
    }
    const overflow = fresh.length - MAX_INBOX_TOASTS
    if (overflow > 0) {
      port.show({
        tone: "info",
        title: `and ${String(overflow)} more need you`,
        description: "Open the inbox to see them all.",
        action: {
          label: "Open",
          onSelect: () => {
            navigate("/inbox")
          },
        },
      })
    }
  }, [navigate, pathname, port, snapshotAt, threads])
}
