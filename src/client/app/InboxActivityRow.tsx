import { memo, useCallback } from "react"
import type { InboxActivityItem } from "#shared/inbox/types.ts"
import { formatSidebarAgeLabel } from "#client/lib/formatters.ts"
import { activityPreview, activitySubtitle, activityTitle, itemSourceName, itemStateDisplay } from "#client/lib/inboxPresentation.ts"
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
        title={activityTitle(item)}
        subtitle={activitySubtitle(item)}
        technicalKey={item.subject}
        age={formatSidebarAgeLabel(item.ts, now)}
        preview={activityPreview(item)}
        display={itemStateDisplay(item)}
        onClick={handleClick}
      />
      <InboxProblemRetry item={item} now={now} />
    </>
  )
}

export const InboxActivityRow = memo(InboxActivityRowImpl)
