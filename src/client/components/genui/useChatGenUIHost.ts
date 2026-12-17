import { useMemo } from "react"
import { jsonObjectSchema, type DatasetDecl, type DatasetQuery } from "#shared/genui/index.ts"
import type { JsonObject } from "#shared/json.ts"
import { domAdapter } from "#client/adapters/dom.adapter.ts"
import { useOptionalKannaSocket } from "#client/app/KannaSocketProvider.tsx"
import type { GenUIHost } from "#client/components/genui/host.tsx"

function toJsonObject(value: DatasetDecl | DatasetQuery): JsonObject {
  const parsed = jsonObjectSchema.safeParse(value)
  if (!parsed.success) throw new Error("The view's data description is not plain JSON")
  return parsed.data
}

export function useChatGenUIHost(chatId: string | null, workspaceRoot: string | null): GenUIHost {
  const socket = useOptionalKannaSocket()
  return useMemo((): GenUIHost => {
    const live = socket !== null && chatId !== null
    return {
      chatId,
      readonly: !live,
      workspaceRoot,
      queryDataset: live
        ? async (decl, query, refresh) => {
            return await socket.command({ type: "genui.dataset.query", chatId, dataset: toJsonObject(decl), query: toJsonObject(query), refresh })
          }
        : null,
      approveTool: live
        ? async (server, tool) => {
            await socket.command({ type: "genui.dataset.approve", chatId, server, tool })
          }
        : null,
      sendToAgent: live
        ? async (content) => {
            await socket.command({ type: "chat.send", chatId, content })
          }
        : null,
      openLink: (url) => domAdapter.openWindow(url, "_blank", "noopener,noreferrer"),
      ChartRenderer: null,
      FlowRenderer: null,
    }
  }, [chatId, socket, workspaceRoot])
}
