import type { z } from "zod"
import type { pushSettingsSchema } from "#shared/settings/settings.schema.ts"
import { DEFAULT_VAPID_SUBJECT, isValidVapidSubject } from "#shared/vapid-subject.ts"
import { readSettingsSection } from "#shared/settings/read-fields.ts"

export type PushSettings = z.output<typeof pushSettingsSchema>

export const PUSH_DEFAULTS: PushSettings = {
  contactSubject: DEFAULT_VAPID_SUBJECT,
}

export function normalizePushSettings<T>(value: T, warnings: string[]): PushSettings {
  const section = readSettingsSection(value, "push", warnings)
  const contactSubject = section.trimmedString("contactSubject", PUSH_DEFAULTS.contactSubject)
  if (!isValidVapidSubject(contactSubject)) {
    section.warn("contactSubject", "a mailto: address or https: URL with a routable domain")
    return { contactSubject: PUSH_DEFAULTS.contactSubject }
  }
  return { contactSubject }
}
