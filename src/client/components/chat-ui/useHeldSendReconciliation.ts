import { useEffect, useMemo } from "react"
import type { HydratedTranscriptMessage } from "../../../shared/transcript-types"
import type { QueuedChatMessage } from "../../../shared/types"
import { heldSendsOf, useChatInputStore, type HeldSend } from "../../stores/chatInputStore"

const OPTIMISTIC_PREFIX = "optimistic:"
const NO_SENDS: readonly HeldSend[] = []

function recordedSendIds(messages: readonly HydratedTranscriptMessage[], queued: readonly QueuedChatMessage[]): ReadonlySet<string> {
  const ids = new Set<string>()
  for (const message of messages) {
    if (message.kind === "user_prompt" && message.clientSendId && !message.id.startsWith(OPTIMISTIC_PREFIX)) ids.add(message.clientSendId)
  }
  for (const message of queued) {
    if (message.clientSendId) ids.add(message.clientSendId)
  }
  return ids
}

export function useHeldSendReconciliation(
  chatId: string | null,
  messages: readonly HydratedTranscriptMessage[],
  queued: readonly QueuedChatMessage[],
): void {
  const sends = useChatInputStore((state) => (chatId ? heldSendsOf(state, chatId) : NO_SENDS))
  const confirmDelivered = useChatInputStore((state) => state.confirmDelivered)
  const recorded = useMemo(() => recordedSendIds(messages, queued), [messages, queued])
  useEffect(() => {
    if (!chatId) return
    for (const send of sends) {
      if (send.status === "unconfirmed" && recorded.has(send.sendId)) confirmDelivered(chatId, send.sendId)
    }
  }, [chatId, confirmDelivered, recorded, sends])
}
