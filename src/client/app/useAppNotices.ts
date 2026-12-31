import { useMemo } from "react"
import { deriveNotices, type AppNotice } from "#client/app/notices.ts"
import { sessionIndexOf } from "#client/lib/sessionIndex.ts"
import { selectInboxItems, selectInboxThreads, useInboxStore } from "#client/stores/inboxStore.ts"
import { useKannaStateStore } from "#client/stores/kannaStateStore.ts"

export function useAppNotices(): AppNotice[] {
  const sessions = useKannaStateStore((state) => sessionIndexOf(state.sidebarData).sessions)
  const update = useKannaStateStore((state) => state.updateSnapshot)
  const threads = useInboxStore(selectInboxThreads)
  const items = useInboxStore(selectInboxItems)
  return useMemo(() => deriveNotices({ sessions, threads, items, update }), [items, sessions, threads, update])
}
