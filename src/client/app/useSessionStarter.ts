import { useMemo } from "react"
import { useNavigate } from "react-router-dom"
import type { ProjectRoute } from "#shared/commands/results/project.ts"
import { LOCAL_ENVIRONMENT_ID } from "#shared/run-environments/settings.ts"
import { projectGroupIn } from "#shared/sidebar-data.ts"
import { withCommandFeedback } from "#client/lib/commandFeedback.ts"
import { toSendOptions } from "#client/lib/composerSendOptions.ts"
import { uploadFile } from "#client/lib/uploadFile.adapter.ts"
import { HOME_PATH } from "#client/lib/paneTree/index.ts"
import { useChatPreferencesStore } from "#client/stores/chatPreferencesStore.ts"
import { useKannaStateStore } from "#client/stores/kannaStateStore.ts"
import { selectNewSessionEnvironment, useNewSessionStore } from "#client/stores/newSessionStore.ts"
import { usePreferencesStore } from "#client/stores/preferences.ts"
import { useSessionScopeStore } from "#client/stores/sessionScopeStore.ts"
import { makeChatNavigator } from "#client/app/chatNavigator.ts"
import { adoptNewChat } from "#client/app/chatLifecycle.ts"
import { newSessionComposerFor } from "#client/app/newSessionComposer.ts"
import { sendWithFiles } from "#client/app/sendWithFiles.ts"
import { useKannaSocketInstance } from "#client/app/KannaSocketProvider.tsx"

export interface SessionStarter {
  route: (message: string) => Promise<ProjectRoute>
  start: (projectId: string, content: string, owner: string, files: readonly File[]) => Promise<string>
  open: (projectId: string, chatId: string) => void
  takeBack: (chatId: string) => Promise<void>
}

export function useSessionStarter(upload: typeof uploadFile = uploadFile): SessionStarter {
  const socket = useKannaSocketInstance()
  const navigate = useNavigate()
  return useMemo(() => ({
    route: (message: string) => socket.command({ type: "project.route", message }),
    start: async (projectId: string, content: string, owner: string, files: readonly File[]) => {
      const composer = newSessionComposerFor(owner)
      const environmentId = selectNewSessionEnvironment(owner)(useNewSessionStore.getState())
      if (content.length === 0 && files.length === 0) {
        const created = await socket.command({ type: "chat.create", projectId })
        if (environmentId !== LOCAL_ENVIRONMENT_ID) await socket.command({ type: "chat.setEnvironment", chatId: created.chatId, environmentId })
        useChatPreferencesStore.getState().setComposerState(created.chatId, composer)
        return created.chatId
      }
      const options = toSendOptions(composer, true)
      const sent = await sendWithFiles({ projectId, files }, (attachments) => socket.command({
        type: "chat.send",
        projectId,
        content,
        attachments,
        provider: options.provider,
        model: options.model,
        modelOptions: options.modelOptions,
        planMode: options.planMode,
        ...(environmentId === LOCAL_ENVIRONMENT_ID ? {} : { environmentId }),
        autoResumeOnRateLimit: usePreferencesStore.getState().autoResumeOnRateLimit,
      }), { commands: socket, upload })
      useChatPreferencesStore.getState().setComposerState(sent.chatId, composer)
      useNewSessionStore.getState().chooseEnvironment(owner, LOCAL_ENVIRONMENT_ID)
      return sent.chatId
    },
    open: (projectId: string, chatId: string) => {
      adoptNewChat(makeChatNavigator(navigate), {
        chatId,
        projectId,
        sourceState: useChatPreferencesStore.getState().getComposerState(chatId),
        project: projectGroupIn(useKannaStateStore.getState().sidebarData, projectId),
      })
    },
    takeBack: async (chatId: string) => {
      await withCommandFeedback(async () => {
        await socket.command({ type: "chat.cancel", chatId })
        await socket.command({ type: "chat.archive", chatId })
      })
      useSessionScopeStore.getState().takeBackAutoStart(chatId)
      navigate(HOME_PATH)
    },
  }), [navigate, socket, upload])
}
