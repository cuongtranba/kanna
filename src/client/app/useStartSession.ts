import { useCallback } from "react"
import { useNavigate } from "react-router-dom"
import { toSendOptions } from "../lib/composerSendOptions"
import { chatPath } from "../lib/paneTree"
import { useChatPreferencesStore } from "../stores/chatPreferencesStore"
import { useKannaStateStore } from "../stores/kannaStateStore"
import { usePreferencesStore } from "../stores/preferences"
import { useKannaSocketInstance } from "./KannaSocketProvider"

export function useStartSession(): (projectId: string, content: string) => Promise<void> {
  const socket = useKannaSocketInstance()
  const navigate = useNavigate()
  return useCallback(async (projectId: string, content: string) => {
    const preferences = useChatPreferencesStore.getState()
    const composer = preferences.getComposerState(`new-session:${projectId}`)
    const options = toSendOptions(composer, true)
    const result = await socket.command({
      type: "chat.send",
      projectId,
      content,
      provider: options.provider,
      model: options.model,
      modelOptions: options.modelOptions,
      planMode: options.planMode,
      autoResumeOnRateLimit: usePreferencesStore.getState().autoResumeOnRateLimit,
    })
    preferences.setComposerState(result.chatId, composer)
    useKannaStateStore.getState().setSelectedProjectId(projectId)
    navigate(chatPath(result.chatId))
  }, [navigate, socket])
}
