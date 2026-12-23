import { useCallback } from "react"
import { Clock } from "lucide-react"
import { Button } from "#client/components/ui/button.tsx"
import { unsnoozeActionKey, unsnoozeInboxThread } from "#client/lib/inboxActions.ts"
import { formatSnoozeUntil } from "#client/lib/inboxSnooze.ts"
import { selectSnapshotAt, useInboxStore } from "#client/stores/inboxStore.ts"
import { usePendingAction } from "#client/stores/pendingActionsStore.ts"
import { useOptionalKannaSocket } from "#client/app/KannaSocketProvider.tsx"

interface Props {
  threadId: string
  until: number
}

export function InboxSnoozedNotice({ threadId, until }: Props) {
  const socket = useOptionalKannaSocket()
  const snapshotAt = useInboxStore(selectSnapshotAt)
  const unsnoozing = usePendingAction(unsnoozeActionKey(threadId))
  const handleUnsnooze = useCallback(() => unsnoozeInboxThread(socket, threadId), [socket, threadId])
  return (
    <div className="mx-auto flex w-full max-w-[720px] items-center gap-2 text-xs text-muted-foreground">
      <Clock className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
      <span className="min-w-0 flex-1 truncate tabular-nums">Snoozed until {formatSnoozeUntil(until, snapshotAt)}</span>
      <Button variant="secondary" size="sm" pending={unsnoozing} onClick={handleUnsnooze}>
        Unsnooze
      </Button>
    </div>
  )
}
