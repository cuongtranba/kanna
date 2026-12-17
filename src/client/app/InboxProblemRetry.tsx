import { useCallback } from "react"
import { HARNESS_PROBLEM_RETRY_NOTE_MAX_CHARS, harnessProblemRetryLine, harnessProblemRetryTakesNote } from "#shared/harness-problem.ts"
import { reportedProblemOf } from "#shared/inbox/policy.ts"
import type { InboxActivityItem } from "#shared/inbox/types.ts"
import { Button } from "#client/components/ui/button.tsx"
import { Input } from "#client/components/ui/input.tsx"
import { formatSidebarAgeLabel } from "#client/lib/formatters.ts"
import { retryInboxProblem, retryProblemActionKey } from "#client/lib/inboxActions.ts"
import { useInboxStore } from "#client/stores/inboxStore.ts"
import { usePendingAction } from "#client/stores/pendingActionsStore.ts"
import { useOptionalKannaSocket } from "#client/app/KannaSocketProvider.tsx"

const ROW_CLASS = "pb-3 pl-[76px] pr-4"
const NOTE_LABEL = "What did you fix? (optional)"

interface Props {
  item: InboxActivityItem
  now: number
}

function RetryForm({ item, takesNote }: { item: InboxActivityItem; takesNote: boolean }) {
  const socket = useOptionalKannaSocket()
  const note = useInboxStore((state) => state.retryNotes[item.id] ?? "")
  const pending = usePendingAction(retryProblemActionKey(item.id))

  const handleNote = useCallback(
    (event: React.ChangeEvent<HTMLInputElement>) => useInboxStore.getState().setRetryNote(item.id, event.target.value),
    [item.id],
  )
  const handleSubmit = useCallback(
    (event: React.FormEvent<HTMLFormElement>) => {
      event.preventDefault()
      retryInboxProblem(socket, item.id, note)
    },
    [item.id, note, socket],
  )

  return (
    <form onSubmit={handleSubmit} className={`flex items-center gap-2 ${ROW_CLASS}`}>
      {takesNote ? (
        <Input
          aria-label={NOTE_LABEL}
          placeholder={NOTE_LABEL}
          maxLength={HARNESS_PROBLEM_RETRY_NOTE_MAX_CHARS}
          value={note}
          disabled={pending}
          onChange={handleNote}
          className="h-8 min-w-0 flex-1 text-xs"
        />
      ) : (
        <span className="min-w-0 flex-1 truncate text-xs text-muted-foreground">Retry resumes the loop if it stopped.</span>
      )}
      <Button type="submit" size="sm" pending={pending} className="shrink-0">
        Retry
      </Button>
    </form>
  )
}

export function InboxProblemRetry({ item, now }: Props) {
  const problem = reportedProblemOf(item)
  if (problem === null) return null
  if (item.retried !== undefined) {
    return (
      <p className={`break-words text-xs text-muted-foreground ${ROW_CLASS}`}>
        <span className="tabular-nums">Retried {formatSidebarAgeLabel(item.retried.at, now)}</span> · {harnessProblemRetryLine(item.retried.route)}
      </p>
    )
  }
  return <RetryForm item={item} takesNote={harnessProblemRetryTakesNote(problem.origin)} />
}
