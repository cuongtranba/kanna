import type { z } from "zod"
import type { typographySettingsSchema } from "#shared/settings/settings.schema.ts"
import { DEFAULT_FONT_SCALE_STEP, FONT_SCALE_STEPS } from "#shared/design/typography.ts"
import { readSettingsSection } from "#shared/settings/read-fields.ts"

export type TypographySettings = z.output<typeof typographySettingsSchema>

export const TYPOGRAPHY_DEFAULTS: TypographySettings = {
  scale: DEFAULT_FONT_SCALE_STEP,
}

export function normalizeTypographySettings<T>(value: T, warnings: string[]): TypographySettings {
  const section = readSettingsSection(value, "typography", warnings)
  return {
    scale: section.member(
      "scale",
      FONT_SCALE_STEPS,
      TYPOGRAPHY_DEFAULTS.scale,
      `one of: ${FONT_SCALE_STEPS.join(", ")}`,
    ),
  }
}
