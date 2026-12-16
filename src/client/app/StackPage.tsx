import type { SessionEntry } from "../lib/sessionIndex"

export interface StackViewProps {
  stack: { stackId: string; title: string; members: ReadonlyArray<{ projectId: string; label: string }> }
  sessions: readonly SessionEntry[]
  nowMs: number
  onNavigate: (path: string) => void
  onOpenChat: (chatId: string) => void
}

export function StackView(_props: StackViewProps) {
  return null
}
