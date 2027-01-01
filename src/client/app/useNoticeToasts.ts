import { useEffect, useRef } from "react"
import { useLocation, useNavigate } from "react-router-dom"
import { INBOX_PATH, isSilenced, notificationHeadline } from "#shared/notifications.ts"
import type { PushPreferences } from "#shared/types.ts"
import { arrivingNotices, type AppNotice } from "#client/app/notices.ts"
import { noticeToasts, type NoticeToastPort } from "#client/stores/noticeToastStore.ts"

function isOnScreen(notice: Pick<AppNotice, "path">, pathname: string): boolean {
  if (notice.path === pathname) return true
  return notice.path.startsWith(INBOX_PATH) && pathname.startsWith(INBOX_PATH)
}

export function useNoticeToasts(
  notices: readonly AppNotice[],
  ready: boolean,
  preferences: PushPreferences | null,
  port: NoticeToastPort = noticeToasts,
): void {
  const { pathname } = useLocation()
  const navigate = useNavigate()
  const knownRef = useRef<ReadonlySet<string> | null>(null)

  useEffect(() => {
    if (!ready) return
    const previous = knownRef.current
    knownRef.current = new Set(notices.map((notice) => notice.id))
    if (previous === null) return
    for (const notice of arrivingNotices(previous, notices)) {
      if (isSilenced(notice, preferences) || isOnScreen(notice, pathname)) continue
      port.show({
        tone: notice.tone,
        title: notificationHeadline(notice.kind, notice.title),
        description: notice.source,
        action: {
          label: "Open",
          run: () => {
            navigate(notice.path)
          },
        },
      })
    }
  }, [navigate, notices, pathname, port, preferences, ready])
}
