import { useEffect, useMemo } from "react"
import type { HydratedTranscriptMessage } from "../../../shared/transcript-types"
import { heldSendsOf, useChatInputStore, type HeldSend } from "../../stores/chatInputStore"

const OPTIMISTIC_PREFIX = "optimistic:"
const NO_SENDS: readonly HeldSend[] = []

function lastServerEntryId(messages: readonly HydratedTranscriptMessage[]): string | null {
  for (let index = messages.length - 1; index >= 0; index -= 1) {
    const id = messages[index]?.id
    if (id !== undefined && !id.startsWith(OPTIMISTIC_PREFIX)) return id
  }
  return null
}

function wasDelivered(messages: readonly HydratedTranscriptMessage[], send: HeldSend): boolean {
  const after = send.afterEntryId === null ? -1 : messages.findIndex((message) => message.id === send.afterEntryId)
  return messages.slice(after + 1).some((message) => message.kind === "user_prompt" && !message.id.startsWith(OPTIMISTIC_PREFIX) && message.content === send.text)
}

export function useHeldSendReconciliation(chatId: string | null, messages: readonly HydratedTranscriptMessage[]): string | null {
  const sends = useChatInputStore((state) => (chatId ? heldSendsOf(state, chatId) : NO_SENDS))
  const confirmDelivered = useChatInputStore((state) => state.confirmDelivered)
  useEffect(() => {
    if (!chatId) return
    for (const send of sends) {
      if (send.status === "unconfirmed" && wasDelivered(messages, send)) confirmDelivered(chatId, send.sendId)
    }
  }, [chatId, confirmDelivered, messages, sends])
  return useMemo(() => lastServerEntryId(messages), [messages])
}
