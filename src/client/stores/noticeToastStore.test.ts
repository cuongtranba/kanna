import { beforeEach, expect, test } from "vite-plus/test"
import { noticeToasts, staysUntilDismissed, toastFailure, useNoticeToastStore, type NoticeToastRequest } from "#client/stores/noticeToastStore.ts"

beforeEach(() => {
  useNoticeToastStore.setState(useNoticeToastStore.getInitialState())
})

test("each toast gets its own id, so two identical messages dismiss separately", () => {
  noticeToasts.show({ tone: "muted", title: "Archived" })
  noticeToasts.show({ tone: "muted", title: "Archived" })
  const [first, second] = useNoticeToastStore.getState().toasts
  expect(first?.id).not.toBe(second?.id)
  useNoticeToastStore.getState().dismiss(first?.id ?? "")
  expect(useNoticeToastStore.getState().toasts).toEqual([second])
})

test("dismissing a toast that is already gone leaves the list untouched", () => {
  noticeToasts.show({ tone: "muted", title: "Archived" })
  const before = useNoticeToastStore.getState().toasts
  useNoticeToastStore.getState().dismiss("toast-missing")
  expect(useNoticeToastStore.getState().toasts).toBe(before)
})

test("what needs you or failed stays until dismissed and the rest may leave on its own", () => {
  expect(staysUntilDismissed({ tone: "attention" })).toBe(true)
  expect(staysUntilDismissed({ tone: "destructive" })).toBe(true)
  expect(staysUntilDismissed({ tone: "muted" })).toBe(false)
  expect(staysUntilDismissed({ tone: "active" })).toBe(false)
})

test("a failure is a destructive toast on whichever port it is given", () => {
  const shown: NoticeToastRequest[] = []
  toastFailure("Pull failed", "Remote rejected the push.", { show: (request) => shown.push(request) })
  toastFailure("Import failed")
  expect(shown).toEqual([{ tone: "destructive", title: "Pull failed", description: "Remote rejected the push." }])
  expect(useNoticeToastStore.getState().toasts).toMatchObject([{ tone: "destructive", title: "Import failed" }])
})
