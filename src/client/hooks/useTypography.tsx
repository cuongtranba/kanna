
import { useEffect, type ReactNode } from "react"
import { useAppSettingsStore } from "#client/stores/appSettingsStore.ts"
import { usePreferencesStore } from "#client/stores/preferences.ts"
import { resolveEffectiveScaleStep, resolveTypographyVars } from "#shared/design/typography.ts"
import type { DomPort } from "#client/ports/domPort.ts"
import { domAdapter } from "#client/adapters/dom.adapter.ts"

export function TypographyProvider({ children, dom = domAdapter }: { children: ReactNode; dom?: DomPort }) {
  const serverDefault = useAppSettingsStore((s) => s.settings?.typography?.scale)
  const deviceOverride = usePreferencesStore((s) => s.typographyOverride)
  const cacheTypographyServerDefault = usePreferencesStore((s) => s.cacheTypographyServerDefault)
  const step = resolveEffectiveScaleStep(deviceOverride, serverDefault)

  useEffect(() => {
    for (const [property, value] of Object.entries(resolveTypographyVars({ scale: step }))) {
      dom.setDocumentElementStyleProperty(property, value)
    }
  }, [step, dom])

  useEffect(() => {
    if (serverDefault !== undefined) {
      cacheTypographyServerDefault(serverDefault)
    }
  }, [serverDefault, cacheTypographyServerDefault])

  return <>{children}</>
}
