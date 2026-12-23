import { describe, expect, test } from "vite-plus/test"
import {
  selectChatSoundId,
  selectChatSoundPreference,
  selectCustomModels,
  selectEditorCommandTemplate,
  selectEditorPreset,
  selectMinColumnWidth,
  selectScrollbackLines,
  useAppSettingsStore,
} from "#client/stores/appSettingsStore.ts"
import { DEFAULT_CHAT_SOUND_ID, DEFAULT_CHAT_SOUND_PREFERENCE } from "#shared/settings/chat-sound.ts"
import { DEFAULT_EDITOR_PRESET, getDefaultEditorCommandTemplate } from "#shared/settings/editor.ts"
import { DEFAULT_TERMINAL_MIN_COLUMN_WIDTH } from "#shared/terminal-column-width.ts"
import { DEFAULT_TERMINAL_SCROLLBACK } from "#shared/terminal-scrollback.ts"

test("every preference selector gives the shipped default until settings arrive", () => {
  const unloaded = useAppSettingsStore.getInitialState()
  expect(unloaded.settings).toBeNull()
  expect(selectScrollbackLines(unloaded)).toBe(DEFAULT_TERMINAL_SCROLLBACK)
  expect(selectMinColumnWidth(unloaded)).toBe(DEFAULT_TERMINAL_MIN_COLUMN_WIDTH)
  expect(selectEditorPreset(unloaded)).toBe(DEFAULT_EDITOR_PRESET)
  expect(selectEditorCommandTemplate(unloaded)).toBe(getDefaultEditorCommandTemplate(DEFAULT_EDITOR_PRESET))
  expect(selectChatSoundPreference(unloaded)).toBe(DEFAULT_CHAT_SOUND_PREFERENCE)
  expect(selectChatSoundId(unloaded)).toBe(DEFAULT_CHAT_SOUND_ID)
})

describe("terminal preference selectors", () => {
  test("selectScrollbackLines returns settings value when present", () => {
    const result = selectScrollbackLines({ settings: { terminal: { scrollbackLines: 9999 } } } as never)
    expect(result).toBe(9999)
  })
})

describe("chatSound selectors", () => {
  test("selectChatSoundPreference returns settings value when present", () => {
    const result = selectChatSoundPreference({ settings: { chatSoundPreference: "never" } } as never)
    expect(result).toBe("never")
  })
})

describe("selectCustomModels", () => {
  test("returns a stable empty ref when settings are unset", () => {
    const a = selectCustomModels({ settings: null } as never)
    const b = selectCustomModels({ settings: null } as never)
    expect(a).toBe(b)
    expect(a).toEqual([])
  })

  test("returns the settings.customModels array when present", () => {
    const models = [
      { id: "claude-x", label: "X", provider: "claude" as const, createdAt: 1, updatedAt: 1 },
    ]
    const result = selectCustomModels({ settings: { customModels: models } } as never)
    expect(result).toBe(models)
  })
})
