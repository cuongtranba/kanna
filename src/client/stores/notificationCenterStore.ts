import { create } from "zustand"

export const NOTICE_FILTERS = ["all", "needs_you"] as const
export type NoticeFilter = (typeof NOTICE_FILTERS)[number]

interface NotificationCenterState {
  filter: NoticeFilter
  setFilter: (filter: NoticeFilter) => void
}

export const useNotificationCenterStore = create<NotificationCenterState>()((set) => ({
  filter: "all",
  setFilter: (filter) => set({ filter }),
}))
