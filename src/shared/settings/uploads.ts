import type { z } from "zod"
import type { uploadSettingsSchema } from "#shared/settings/settings.schema.ts"
import type { NumericBound } from "#shared/numeric.ts"
import { readSettingsSection } from "#shared/settings/read-fields.ts"

export type UploadSettings = z.output<typeof uploadSettingsSchema>

export const UPLOAD_DEFAULTS: UploadSettings = {
  maxFileSizeMb: 2048,
}

export const UPLOAD_MAX_FILE_SIZE_MB_MIN = 1
export const UPLOAD_MAX_FILE_SIZE_MB_MAX = 51200

export const UPLOAD_MAX_FILE_SIZE_MB_BOUND = {
  path: "uploads.maxFileSizeMb",
  min: UPLOAD_MAX_FILE_SIZE_MB_MIN,
  max: UPLOAD_MAX_FILE_SIZE_MB_MAX,
  integer: false,
} as const satisfies NumericBound

export function normalizeUploadSettings<T>(value: T, warnings: string[]): UploadSettings {
  const section = readSettingsSection(value, "uploads", warnings)
  return {
    maxFileSizeMb: section.bounded("maxFileSizeMb", UPLOAD_MAX_FILE_SIZE_MB_BOUND, UPLOAD_DEFAULTS.maxFileSizeMb, "clamp"),
  }
}
