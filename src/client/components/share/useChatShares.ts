import { useCallback, useEffect } from "react"
import type { KannaSocket } from "#client/app/socket.ts"
import { runDetached } from "#client/lib/runDetached.ts"
import { describeShareFailure } from "#client/components/share/describeShareFailure.ts"
import { useShareStore } from "#client/components/share/share-store.ts"
import { SHARE_CMD_LIST, SHARE_CMD_MINT, SHARE_CMD_REVOKE } from "#shared/session-share/protocol.ts"
import type { ShareSummary } from "#shared/session-share/types.ts"

export interface ChatShares {
  shares: readonly ShareSummary[] | null
  mintShare: (chatId: string) => Promise<void>
  revokeShare: (tokenId: string) => Promise<void>
}

export function useChatShares(socket: Pick<KannaSocket, "command" | "onStatus">, chatId: string | null): ChatShares {
  const shares = useShareStore((s) => s.listForChat(chatId ?? ""))
  const setShares = useShareStore((s) => s.setShares)
  const addShare = useShareStore((s) => s.addShare)
  const removeShare = useShareStore((s) => s.removeShare)

  useEffect(() => {
    if (!chatId) return
    const load = async () => {
      const reply = await socket.command({ type: SHARE_CMD_LIST, payload: { chatId } })
      setShares(chatId, reply.data.shares)
    }
    return socket.onStatus((status) => {
      if (status === "connected") runDetached(SHARE_CMD_LIST, load())
    })
  }, [chatId, setShares, socket])

  const mintShare = useCallback(async (mintedChatId: string): Promise<void> => {
    const reply = await socket.command({ type: SHARE_CMD_MINT, payload: { chatId: mintedChatId } })
    if (!reply.ok) throw new Error(describeShareFailure(reply.error))
    addShare(mintedChatId, reply.data.summary)
  }, [addShare, socket])

  const revokeShare = useCallback(async (tokenId: string): Promise<void> => {
    if (!chatId) return
    const reply = await socket.command({ type: SHARE_CMD_REVOKE, payload: { tokenId } })
    if (!reply.ok) throw new Error(describeShareFailure(reply.error))
    removeShare(chatId, tokenId)
  }, [chatId, removeShare, socket])

  return { shares, mintShare, revokeShare }
}
