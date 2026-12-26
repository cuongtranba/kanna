import type { z } from "zod"
import type { renderingSettingsSchema } from "#shared/settings/settings.schema.ts"
import { readSettingsSection } from "#shared/settings/read-fields.ts"

export type RenderingSettings = z.output<typeof renderingSettingsSchema>

export const RENDERING_SETTINGS_DEFAULTS: RenderingSettings = {
  holdHiddenLiveText: false,
  highlightInWorker: false,
  terminalWebgl: false,
}

export function normalizeRenderingSettings<T>(value: T, warnings: string[]): RenderingSettings {
  const section = readSettingsSection(value, "rendering", warnings)
  return {
    holdHiddenLiveText: section.boolean("holdHiddenLiveText", RENDERING_SETTINGS_DEFAULTS.holdHiddenLiveText),
    highlightInWorker: section.boolean("highlightInWorker", RENDERING_SETTINGS_DEFAULTS.highlightInWorker),
    terminalWebgl: section.boolean("terminalWebgl", RENDERING_SETTINGS_DEFAULTS.terminalWebgl),
  }
}
