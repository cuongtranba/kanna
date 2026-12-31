import { renderChatLinks } from "#client/components/messages/renderChatLinks.tsx"
import { runDetached } from "#client/lib/runDetached.ts"

export type NoticeTone = "error" | "warning" | "success" | "info"

export interface NoticeAction {
  label: string
  onSelect: () => void
}

export interface NoticeRequest {
  tone: NoticeTone
  title: string
  description?: string
  action?: NoticeAction
}

export interface NoticePort {
  show(request: NoticeRequest): void
}

function stickyErrorOptions(request: NoticeRequest) {
  if (request.tone !== "error") return {}
  return { id: `${request.title}\n${request.description ?? ""}`, duration: Number.POSITIVE_INFINITY }
}

export const sonnerNoticePort: NoticePort = {
  show(request) {
    const { action, description } = request
    runDetached(
      "notice",
      import("sonner").then(({ toast }) => {
        toast[request.tone](request.title, {
          ...stickyErrorOptions(request),
          ...(description === undefined ? {} : { description: renderChatLinks(description) }),
          ...(action === undefined ? {} : { action: { label: action.label, onClick: action.onSelect } }),
        })
      }),
    )
  },
}
