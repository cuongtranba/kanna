import { useEffect } from "react"
import { Monitor, Moon, Sun } from "lucide-react"
import { APP_VERSION } from "#shared/branding.ts"
import { isChatSoundId, isChatSoundPreference, isEditorPreset, type UpdateSnapshot } from "#shared/types.ts"
import { isFontScaleStep, resolveEffectiveScaleStep, type FontScaleStep } from "#shared/design/typography.ts"
import type { EditorPreset } from "#shared/protocol.ts"
import { EDITOR_OPTIONS, EditorIcon } from "#client/components/editor-icons.tsx"
import { SettingsRow } from "#client/components/settings/SettingsList.tsx"
import { Button } from "#client/components/ui/button.tsx"
import { Input } from "#client/components/ui/input.tsx"
import { SegmentedControl } from "#client/components/ui/segmented-control.tsx"
import { Select, SelectContent, SelectGroup, SelectItem, SelectTrigger, SelectValue } from "#client/components/ui/select.tsx"
import { useTheme, type ThemePreference } from "#client/hooks/useTheme.tsx"
import { playChatNotificationSound } from "#client/lib/chatSounds.ts"
import { runDetached } from "#client/lib/runDetached.ts"
import { handleTextInputKeyDown } from "#client/lib/settings-input.ts"
import {
  selectChatSoundId,
  selectChatSoundPreference,
  selectEditorCommandTemplate,
  selectEditorPreset,
  useAppSettingsStore,
} from "#client/stores/appSettingsStore.ts"
import {
  CHAT_SOUND_OPTIONS,
  useChatSoundPreferencesStore,
  type ChatSoundId,
  type ChatSoundPreference,
} from "#client/stores/chatSoundPreferencesStore.ts"
import { useGeneralSettingsStore } from "#client/stores/generalSettingsStore.ts"
import { runPendingAction, usePendingAction } from "#client/stores/pendingActionsStore.ts"
import { usePreferencesStore } from "#client/stores/preferences.ts"
import { getDefaultEditorCommandTemplate, useTerminalPreferencesStore } from "#client/stores/terminalPreferencesStore.ts"
import type { KannaState } from "#client/app/useKannaState.ts"
import { useAppSettingsWriter } from "#client/app/useAppSettingsWriter.ts"

const themeOptions: Array<{ value: ThemePreference; label: string; icon: typeof Sun }> = [
  { value: "light", label: "Light", icon: Sun },
  { value: "dark", label: "Dark", icon: Moon },
  { value: "system", label: "System", icon: Monitor },
]

const typographyScaleOptions: { value: FontScaleStep; label: string }[] = [
  { value: "sm", label: "Small" },
  { value: "md", label: "Default" },
  { value: "lg", label: "Large" },
  { value: "xl", label: "Extra large" },
  { value: "xxl", label: "XX-large" },
]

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

function updateStatusLabel(snapshot: UpdateSnapshot | null): string {
  if (snapshot?.status === "checking") return "Checking for updates…"
  if (snapshot?.status === "updating") return "Installing update…"
  if (snapshot?.status === "restart_pending") return "Restarting Kanna…"
  if (snapshot?.status === "available") {
    return `Update available${snapshot.latestVersion ? `: ${snapshot.latestVersion}` : ""}`
  }
  if (snapshot?.status === "up_to_date") return "Up to date"
  if (snapshot?.status === "error") return "Update check failed"
  return "Not checked yet"
}

function ApplicationUpdateRow({ updateSnapshot }: { updateSnapshot: UpdateSnapshot | null }) {
  return (
    <SettingsRow
      title="Application update"
      description={(
        <>
          <span>{updateStatusLabel(updateSnapshot)}.</span>
          {updateSnapshot?.lastCheckedAt ? (
            <span> Last checked {new Intl.DateTimeFormat(undefined, {
              month: "short",
              day: "numeric",
              hour: "numeric",
              minute: "2-digit",
            }).format(updateSnapshot.lastCheckedAt)}.</span>
          ) : null}
          {updateSnapshot?.error ? (
            <span> {updateSnapshot.error}</span>
          ) : null}
        </>
      )}
      bordered={false}
    >
      <div className="text-right text-sm text-foreground">
        <div>Current: {updateSnapshot?.currentVersion ?? APP_VERSION}</div>
        <div className="text-xs text-muted-foreground">
          Latest: {updateSnapshot?.latestVersion ?? "Unknown"}
        </div>
      </div>
    </SettingsRow>
  )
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
        description="Play a pop when a session starts waiting on you or the unread session count increases"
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

function DefaultEditorRows({ state }: { state: Pick<KannaState, "handleWriteAppSettings"> }) {
  const { write } = useAppSettingsWriter(state)
  const editorPreset = useAppSettingsStore(selectEditorPreset)
  const editorCommandTemplate = useAppSettingsStore(selectEditorCommandTemplate)
  const setEditorPreset = useTerminalPreferencesStore((store) => store.setEditorPreset)
  const setEditorCommandTemplate = useTerminalPreferencesStore((store) => store.setEditorCommandTemplate)
  const editorCommandDraft = useGeneralSettingsStore((s) => s.drafts.editorCommand)
  const patchDrafts = useGeneralSettingsStore((s) => s.patchDrafts)

  useEffect(() => {
    patchDrafts({ editorCommand: editorCommandTemplate })
  }, [editorCommandTemplate, patchDrafts])

  function commitEditorCommand() {
    setEditorCommandTemplate(editorCommandDraft)
    write({ editor: { commandTemplate: editorCommandDraft } })
  }

  function handleEditorPresetChange(nextPreset: EditorPreset) {
    setEditorPreset(nextPreset)
    const commandTemplate = nextPreset === "custom" ? editorCommandTemplate : getDefaultEditorCommandTemplate(nextPreset)
    write({
      editor: {
        preset: nextPreset,
        commandTemplate,
      },
    })
  }

  const customEditorPreview = editorCommandDraft
    .replaceAll("{path}", "/Users/jake/Projects/kanna/src/client/app/App.tsx")
    .replaceAll("{line}", "12")
    .replaceAll("{column}", "1")

  return (
    <>
      <SettingsRow
        title="Default editor"
        description="Used when opening transcript links or files from the git diff menu"
        alignStart
      >
        <Select
          value={editorPreset}
          onValueChange={(value) => { if (isEditorPreset(value)) handleEditorPresetChange(value) }}
        >
          <SelectTrigger className="min-w-[180px]">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectGroup>
              {EDITOR_OPTIONS.map((option) => (
                <SelectItem key={option.value} value={option.value}>
                  <span className="flex items-center gap-2">
                    <EditorIcon preset={option.value} className="h-4 w-4 shrink-0" />
                    <span className="truncate">{option.label}</span>
                  </span>
                </SelectItem>
              ))}
            </SelectGroup>
          </SelectContent>
        </Select>
      </SettingsRow>

      {editorPreset === "custom" ? (
        <div className="border-t border-border">
          <div className="flex justify-between gap-8 py-5 pl-6">
            <div className="min-w-0 max-w-xl">
              <div className="text-sm font-medium text-foreground">Command template</div>
              <div className="mt-1 text-13 text-muted-foreground">
                Include {"{path}"} and optionally {"{line}"} and {"{column}"} in your command.
              </div>
            </div>
            <div className="flex min-w-0 max-w-[420px] flex-1 flex-col items-stretch gap-2">
              <Input
                type="text"
                value={editorCommandDraft}
                onChange={(event) => patchDrafts({ editorCommand: event.target.value })}
                onBlur={commitEditorCommand}
                onKeyDown={(event) => handleTextInputKeyDown(event, commitEditorCommand)}
                className="font-mono"
              />
              <div className="text-xs text-muted-foreground">
                Preview: <span className="font-mono">{customEditorPreview}</span>
              </div>
            </div>
          </div>
        </div>
      ) : null}
    </>
  )
}

export function GeneralAppearanceRows({ state }: { state: Pick<KannaState, "handleWriteAppSettings" | "updateSnapshot"> }) {
  const { write } = useAppSettingsWriter(state)
  const { theme, setTheme } = useTheme()
  const typographyOverride = usePreferencesStore((preferences) => preferences.typographyOverride)
  const clearTypographyOverride = usePreferencesStore((preferences) => preferences.clearTypographyOverride)
  const typographyServerDefault = useAppSettingsStore((store) => store.settings?.typography.scale)
  const effectiveTypographyScale = resolveEffectiveScaleStep(typographyOverride, typographyServerDefault)

  function handleThemeChange(nextTheme: ThemePreference) {
    setTheme(nextTheme)
    write({ theme: nextTheme })
  }

  return (
    <>
      <ApplicationUpdateRow updateSnapshot={state.updateSnapshot} />

      <SettingsRow
        title="Theme"
        description="Choose between light, dark, or system appearance"
      >
        <SegmentedControl
          value={theme}
          onValueChange={handleThemeChange}
          options={themeOptions}
          size="sm"
        />
      </SettingsRow>

      <SettingsRow
        title="Typography scale"
        description={
          typographyOverride
            ? "This device uses its own text size instead of the account default."
            : "Choose how large text and UI elements appear across the app."
        }
      >
        <div className="flex items-center gap-3">
          <Select
            value={effectiveTypographyScale}
            onValueChange={(value) => { if (isFontScaleStep(value)) write({ typography: { scale: value } }) }}
          >
            <SelectTrigger className="min-w-[180px]">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectGroup>
                {typographyScaleOptions.map((option) => (
                  <SelectItem key={option.value} value={option.value}>
                    {option.label}
                  </SelectItem>
                ))}
              </SelectGroup>
            </SelectContent>
          </Select>
          {typographyOverride ? (
            <Button type="button" variant="link" size="sm" onClick={clearTypographyOverride}>
              Use account default
            </Button>
          ) : null}
        </div>
      </SettingsRow>

      <ChatSoundRows state={state} />
      <DefaultEditorRows state={state} />
    </>
  )
}
