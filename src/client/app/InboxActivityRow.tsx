import { memo, useCallback } from "react"
import type { InboxActivityItem } from "#shared/inbox/types.ts"
import { formatSidebarAgeLabel } from "#client/lib/formatters.ts"
import { itemSourceName, itemStateDisplay, subjectLabel } from "#client/lib/inboxPresentation.ts"
import { InboxProblemRetry } from "#client/app/InboxProblemRetry.tsx"
import { InboxRowShell } from "#client/app/InboxRowShell.tsx"

interface Props {
  item: InboxActivityItem
  now: number
  onOpen: (item: InboxActivityItem) => void
}

function InboxActivityRowImpl({ item, now, onOpen }: Props) {
  const handleClick = useCallback(() => onOpen(item), [onOpen, item])
  const source = itemSourceName(item.source)
  return (
    <>
      <InboxRowShell
        unread={item.unread}
        selected={false}
        avatarName={source}
        title={item.title}
        subtitle={`${source} · ${subjectLabel(item.subject)}`}
        age={formatSidebarAgeLabel(item.ts, now)}
        preview={item.preview}
        display={itemStateDisplay(item)}
        onClick={handleClick}
      />
      <InboxProblemRetry item={item} now={now} />
    </>
  )
}

export const InboxActivityRow = memo(InboxActivityRowImpl)
