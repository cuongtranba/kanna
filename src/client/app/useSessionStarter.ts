import { useMemo } from "react"
import { useNavigate } from "react-router-dom"
import type { ProjectRoute } from "#shared/commands/results/project.ts"
import { harnessOf } from "#shared/harness-profile.ts"
import { allProjectGroups } from "#shared/sidebar-data.ts"
import { withCommandFeedback } from "#client/lib/commandFeedback.ts"
import { toSendOptions } from "#client/lib/composerSendOptions.ts"
import { composerWithHarnessDefaults } from "#client/lib/harnessDefaults.ts"
import { HOME_PATH } from "#client/lib/paneTree/index.ts"
import { newSessionComposerId, useChatPreferencesStore, type ComposerState } from "#client/stores/chatPreferencesStore.ts"
import { useKannaStateStore } from "#client/stores/kannaStateStore.ts"
import { usePreferencesStore } from "#client/stores/preferences.ts"
import { useSessionScopeStore } from "#client/stores/sessionScopeStore.ts"
import { makeChatNavigator } from "#client/app/chatNavigator.ts"
import { adoptNewChat } from "#client/app/chatLifecycle.ts"
import { useKannaSocketInstance } from "#client/app/KannaSocketProvider.tsx"

export interface SessionStarter {
  route: (message: string) => Promise<ProjectRoute>
  start: (projectId: string, content: string) => Promise<string>
  open: (projectId: string, chatId: string) => void
  takeBack: (chatId: string) => Promise<void>
}

function projectGroupOf(projectId: string) {
  return allProjectGroups(useKannaStateStore.getState().sidebarData).find((group) => group.groupKey === projectId)
}

function newSessionComposer(projectId: string): ComposerState {
  const composer = useChatPreferencesStore.getState().getComposerState(newSessionComposerId(projectId))
  return composerWithHarnessDefaults(composer, harnessOf(projectGroupOf(projectId)))
}

export function useSessionStarter(): SessionStarter {
  const socket = useKannaSocketInstance()
  const navigate = useNavigate()
  return useMemo(() => ({
    route: (message: string) => socket.command({ type: "project.route", message }),
    start: async (projectId: string, content: string) => {
      const composer = newSessionComposer(projectId)
      if (content.length === 0) {
        const created = await socket.command({ type: "chat.create", projectId })
        useChatPreferencesStore.getState().setComposerState(created.chatId, composer)
        return created.chatId
      }
      const options = toSendOptions(composer, true)
      const sent = await socket.command({
        type: "chat.send",
        projectId,
        content,
        provider: options.provider,
        model: options.model,
        modelOptions: options.modelOptions,
        planMode: options.planMode,
        autoResumeOnRateLimit: usePreferencesStore.getState().autoResumeOnRateLimit,
      })
      useChatPreferencesStore.getState().setComposerState(sent.chatId, composer)
      return sent.chatId
    },
    open: (projectId: string, chatId: string) => {
      adoptNewChat(makeChatNavigator(navigate), {
        chatId,
        projectId,
        sourceState: useChatPreferencesStore.getState().getComposerState(chatId),
        project: projectGroupOf(projectId),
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
  }), [navigate, socket])
}
