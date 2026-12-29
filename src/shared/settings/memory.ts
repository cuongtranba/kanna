import type { z } from "zod"
import type { NumericBound } from "#shared/numeric.ts"
import type { memorySettingsSchema } from "#shared/settings/settings.schema.ts"
import { readSettingsSection } from "#shared/settings/read-fields.ts"

export type MemorySettings = z.output<typeof memorySettingsSchema>

export const MEMORY_SETTINGS_DEFAULTS: MemorySettings = {
  enabled: false,
  directory: "",
  extractionEnabled: true,
  dreamEnabled: true,
  dreamMinHours: 24,
  dreamMinSessions: 5,
}

export const MEMORY_DREAM_MIN_HOURS_BOUND = {
  path: "memory.dreamMinHours",
  min: 1,
  max: 720,
  integer: true,
} as const satisfies NumericBound

export const MEMORY_DREAM_MIN_SESSIONS_BOUND = {
  path: "memory.dreamMinSessions",
  min: 1,
  max: 100,
  integer: true,
} as const satisfies NumericBound

export const MEMORY_DISABLE_ENV = "KANNA_DISABLE_MEMORY"

const ABSOLUTE_PATH = /^(\/|[A-Za-z]:[\\/])/

export function isMemoryDirectory(value: string): boolean {
  return value === "" || ABSOLUTE_PATH.test(value)
}

function absoluteDirectory(section: ReturnType<typeof readSettingsSection>): string {
  const directory = section.trimmedString("directory", MEMORY_SETTINGS_DEFAULTS.directory)
  if (isMemoryDirectory(directory)) return directory
  section.warn("directory", "an absolute path, or empty for Kanna's data folder")
  return MEMORY_SETTINGS_DEFAULTS.directory
}

export function normalizeMemorySettings<T>(value: T, warnings: string[]): MemorySettings {
  const section = readSettingsSection(value, "memory", warnings)
  return {
    enabled: section.boolean("enabled", MEMORY_SETTINGS_DEFAULTS.enabled),
    directory: absoluteDirectory(section),
    extractionEnabled: section.boolean("extractionEnabled", MEMORY_SETTINGS_DEFAULTS.extractionEnabled),
    dreamEnabled: section.boolean("dreamEnabled", MEMORY_SETTINGS_DEFAULTS.dreamEnabled),
    dreamMinHours: section.bounded("dreamMinHours", MEMORY_DREAM_MIN_HOURS_BOUND, MEMORY_SETTINGS_DEFAULTS.dreamMinHours, "clamp"),
    dreamMinSessions: section.bounded("dreamMinSessions", MEMORY_DREAM_MIN_SESSIONS_BOUND, MEMORY_SETTINGS_DEFAULTS.dreamMinSessions, "clamp"),
  }
}
