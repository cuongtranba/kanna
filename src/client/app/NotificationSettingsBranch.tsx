import { useEffect, useId, useLayoutEffect, type ReactNode } from "react"
import { isChatSoundId, isChatSoundPreference } from "#shared/types.ts"
import { domAdapter } from "#client/adapters/dom.adapter.ts"
import { AllDevicesNotifications, ThisDeviceNotifications } from "#client/components/settings/PushNotificationsSection.tsx"
import { Notice } from "#client/components/ui/notice.tsx"
import { SettingsRow } from "#client/components/settings/SettingsList.tsx"
import { Select, SelectContent, SelectGroup, SelectItem, SelectTrigger, SelectValue } from "#client/components/ui/select.tsx"
import { playChatNotificationSound } from "#client/lib/chatSounds.ts"
import { runDetached } from "#client/lib/runDetached.ts"
import type { DomPort } from "#client/ports/domPort.ts"
import { selectChatSoundId, selectChatSoundPreference, useAppSettingsStore } from "#client/stores/appSettingsStore.ts"
import {
  CHAT_SOUND_OPTIONS,
  useChatSoundPreferencesStore,
  type ChatSoundId,
  type ChatSoundPreference,
} from "#client/stores/chatSoundPreferencesStore.ts"
import { useGeneralSettingsStore } from "#client/stores/generalSettingsStore.ts"
import { runPendingAction, usePendingAction } from "#client/stores/pendingActionsStore.ts"
import { usePushSettingsStore } from "#client/stores/pushSettingsStore.ts"
import { detectPushSupport, getStoredPushDeviceId } from "#client/app/pushClient.ts"
import { useAppSettingsWriter } from "#client/app/useAppSettingsWriter.ts"
import type { KannaState } from "#client/app/useKannaState.ts"
import { usePushDeviceActions } from "#client/app/usePushDeviceActions.ts"

const chatSoundPreferenceOptions: { value: ChatSoundPreference; label: string }[] = [
  { value: "never", label: "Never" },
  { value: "unfocused", label: "When unfocused" },
  { value: "always", label: "Always" },
]

const CHAT_SOUND_PREFERENCE_KEY = "settings.chatSoundPreference"
const CHAT_SOUND_ID_KEY = "settings.chatSoundId"

export function shouldPreviewChatSoundChange(
  previousValue: string,
  nextValue: string
) {
  return previousValue !== nextValue
}

function ChatSoundRows({ state }: { state: Pick<KannaState, "handleWriteAppSettings"> }) {
  const { writeAsync } = useAppSettingsWriter(state)
  const chatSoundPreference = useAppSettingsStore(selectChatSoundPreference)
  const chatSoundId = useAppSettingsStore(selectChatSoundId)
  const setChatSoundPreference = useChatSoundPreferencesStore((store) => store.setChatSoundPreference)
  const setChatSoundId = useChatSoundPreferencesStore((store) => store.setChatSoundId)
  const chatSoundPreferenceSaving = usePendingAction(CHAT_SOUND_PREFERENCE_KEY)
  const chatSoundIdSaving = usePendingAction(CHAT_SOUND_ID_KEY)

  function handleChatSoundPreferenceChange(nextValue: ChatSoundPreference) {
    if (!shouldPreviewChatSoundChange(chatSoundPreference, nextValue)) {
      return
    }

    setChatSoundPreference(nextValue)
    runPendingAction(CHAT_SOUND_PREFERENCE_KEY, () => writeAsync({ chatSoundPreference: nextValue }))
    runDetached("chat sound preview", playChatNotificationSound(chatSoundId, 1))
  }

  function handleChatSoundIdChange(nextValue: ChatSoundId) {
    if (!shouldPreviewChatSoundChange(chatSoundId, nextValue)) {
      return
    }

    setChatSoundId(nextValue)
    runPendingAction(CHAT_SOUND_ID_KEY, () => writeAsync({ chatSoundId: nextValue }))
    runDetached("chat sound preview", playChatNotificationSound(nextValue, 1))
  }

  return (
    <>
      <SettingsRow
        title="Session sounds"
        description="Play a sound when a session needs you, finishes or fails"
        bordered={false}
      >
        <Select
          disabled={chatSoundPreferenceSaving}
          value={chatSoundPreference}
          onValueChange={(value) => { if (isChatSoundPreference(value)) handleChatSoundPreferenceChange(value) }}
        >
          <SelectTrigger className="min-w-[180px]">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectGroup>
              {chatSoundPreferenceOptions.map((option) => (
                <SelectItem key={option.value} value={option.value}>
                  {option.label}
                </SelectItem>
              ))}
            </SelectGroup>
          </SelectContent>
        </Select>
      </SettingsRow>

      <SettingsRow
        title="Session sound"
        description="The bundled sound used for session notifications and previews"
      >
        <Select
          disabled={chatSoundIdSaving}
          value={chatSoundId}
          onValueChange={(value) => { if (isChatSoundId(value)) handleChatSoundIdChange(value) }}
        >
          <SelectTrigger className="min-w-[180px]">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectGroup>
              {CHAT_SOUND_OPTIONS.map((option) => (
                <SelectItem key={option.value} value={option.value}>
                  {option.label}
                </SelectItem>
              ))}
            </SelectGroup>
          </SelectContent>
        </Select>
      </SettingsRow>
    </>
  )
}

type PushGroupState = Pick<KannaState, "handleWriteAppSettings" | "pushConfig" | "localProjects" | "socket">

function NotificationGroup({ title, children }: { title: string; children: ReactNode }) {
  const titleId = useId()
  return (
    <section aria-labelledby={titleId} className="border-b border-border pt-6 first:pt-0">
      <h2 id={titleId} className="text-15 font-semibold text-foreground">{title}</h2>
      {children}
    </section>
  )
}

function DeviceNotificationGroups({ state, dom }: { state: PushGroupState; dom: DomPort }) {
  const appSettings = useAppSettingsStore((s) => s.settings)
  const permissionState = usePushSettingsStore((s) => s.permissionState)
  const deviceId = usePushSettingsStore((s) => s.deviceId)
  const contactSubjectDraft = usePushSettingsStore((s) => s.contactSubjectDraft)
  const setContactSubjectDraft = usePushSettingsStore((s) => s.setContactSubjectDraft)
  const detected = usePushSettingsStore((s) => s.detected)
  const setPermissionState = usePushSettingsStore((s) => s.setPermissionState)
  const { handleEnablePush, handleDisablePush } = usePushDeviceActions(state)
  const { pushConfig, socket } = state
  const contactSubject = appSettings?.push.contactSubject

  useLayoutEffect(() => {
    detected(detectPushSupport().state, getStoredPushDeviceId())
  }, [detected])

  useEffect(() => {
    const handler = () => setPermissionState(detectPushSupport().state)
    return dom.addWindowListener("focus", handler)
  }, [dom, setPermissionState])

  useEffect(() => {
    if (contactSubject === undefined) return
    setContactSubjectDraft(contactSubject)
  }, [contactSubject, setContactSubjectDraft])

  if (!pushConfig) return null
  return (
    <>
      <NotificationGroup title="On this device">
        <ThisDeviceNotifications
          permissionState={permissionState}
          isSubscribed={permissionState === "granted" && pushConfig.devices.some((device) => device.id === deviceId)}
          onEnable={handleEnablePush}
          onDisable={handleDisablePush}
          onTest={async () => {
            await socket.command({ type: "push.test" })
          }}
        />
      </NotificationGroup>
      <NotificationGroup title="All devices">
        <AllDevicesNotifications
          config={pushConfig}
          projects={state.localProjects?.projects ?? []}
          contactSubject={contactSubject ?? ""}
          contactSubjectDraft={contactSubjectDraft}
          onContactSubjectDraftChange={setContactSubjectDraft}
          onContactSubjectSave={(value) => state.handleWriteAppSettings({ push: { contactSubject: value } })}
          onMuteToggle={async (localPath, muted) => {
            await socket.command({ type: "push.setProjectMute", localPath, muted })
          }}
          onRemoveDevice={async (id) => {
            await socket.command({ type: "push.unsubscribe", pushDeviceId: id })
          }}
        />
      </NotificationGroup>
    </>
  )
}

export function NotificationSettingsBranch({ state, dom = domAdapter }: { state: KannaState; dom?: DomPort }) {
  const appSettingsError = useGeneralSettingsStore((store) => store.appSettingsError)
  return (
    <>
      {appSettingsError ? (
        <Notice tone="destructive" placement="inline" role="alert" title={appSettingsError} className="mb-4" />
      ) : null}
      <div>
        <NotificationGroup title="In Kanna">
          <ChatSoundRows state={state} />
        </NotificationGroup>
        <DeviceNotificationGroups state={state} dom={dom} />
      </div>
    </>
  )
}
