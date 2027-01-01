import { create } from "zustand"
import type { StatusTone } from "#client/lib/statusLabel.ts"

export const VISIBLE_TOAST_LIMIT = 3
export const TOAST_LIFETIME_MS = 6_000

export interface NoticeToastAction {
  label: string
  run: () => void
}

export interface NoticeToastRequest {
  tone: StatusTone
  title: string
  description?: string
  action?: NoticeToastAction
}

export interface NoticeToast extends NoticeToastRequest {
  id: string
}

export interface NoticeToastPort {
  show(request: NoticeToastRequest): void
}

const NO_TOASTS: readonly NoticeToast[] = []

interface NoticeToastState {
  toasts: readonly NoticeToast[]
  shownCount: number
  held: boolean
  show: (request: NoticeToastRequest) => void
  dismiss: (id: string) => void
  dismissAll: () => void
  hold: () => void
  release: () => void
}

export function staysUntilDismissed(toast: Pick<NoticeToast, "tone">): boolean {
  return toast.tone === "attention" || toast.tone === "destructive"
}

export const useNoticeToastStore = create<NoticeToastState>()((set) => ({
  toasts: NO_TOASTS,
  shownCount: 0,
  held: false,
  show: (request) => set((state) => ({
    shownCount: state.shownCount + 1,
    toasts: [...state.toasts, { ...request, id: `toast-${String(state.shownCount + 1)}` }],
  })),
  dismiss: (id) => set((state) => {
    const toasts = state.toasts.filter((toast) => toast.id !== id)
    return toasts.length === state.toasts.length ? state : { toasts: toasts.length === 0 ? NO_TOASTS : toasts }
  }),
  dismissAll: () => set({ toasts: NO_TOASTS }),
  hold: () => set({ held: true }),
  release: () => set({ held: false }),
}))

export const noticeToasts: NoticeToastPort = {
  show(request) {
    useNoticeToastStore.getState().show(request)
  },
}

export function toastFailure(title: string, description?: string, port: NoticeToastPort = noticeToasts): void {
  port.show({ tone: "destructive", title, ...(description === undefined ? {} : { description }) })
}
