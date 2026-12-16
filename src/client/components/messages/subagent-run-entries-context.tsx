import type { CommandPort } from "../../ports/commandPort"
import { createContext, useContext, type ReactNode } from "react"
import type { ChatHistoryPage } from "../../../shared/types"

export type GetSubagentRunEntries = (chatId: string, runId: string, beforeCursor?: string) => Promise<ChatHistoryPage>

export function subagentRunEntriesLoader(commands: CommandPort): GetSubagentRunEntries {
  return (chatId, runId, beforeCursor) => commands.command({ type: "subagentRun.getEntries", chatId, runId, beforeCursor })
}

const SubagentRunEntriesContext = createContext<GetSubagentRunEntries | null>(null)

export function SubagentRunEntriesProvider({
  children,
  value,
}: {
  children: ReactNode
  value: GetSubagentRunEntries | null
}) {
  return (
    <SubagentRunEntriesContext.Provider value={value}>
      {children}
    </SubagentRunEntriesContext.Provider>
  )
}

export function useSubagentRunEntries(): GetSubagentRunEntries | null {
  return useContext(SubagentRunEntriesContext)
}
