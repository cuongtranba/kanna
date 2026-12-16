import { memo, useCallback } from "react"
import type { InboxActivityItem } from "../../shared/inbox/types"
import { formatSidebarAgeLabel } from "../lib/formatters"
import { activityPreview, activitySubtitle, activityTitle, itemSourceName, itemStateDisplay } from "../lib/inboxPresentation"
import { InboxProblemRetry } from "./InboxProblemRetry"
import { InboxRowShell } from "./InboxRowShell"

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
