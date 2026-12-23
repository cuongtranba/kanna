import type { ReactNode } from "react"
import { makeFakeDomPort } from "#client/adapters/testing/makeFakePorts.ts"
import type { DomPort } from "#client/ports/domPort.ts"
import { ThemeProvider } from "#client/hooks/useTheme.tsx"

const LIGHT_DOM: DomPort = { ...makeFakeDomPort(), matchesMediaQuery: () => false }
const DARK_DOM: DomPort = { ...makeFakeDomPort(), matchesMediaQuery: () => true }

export function TestThemeProvider({ dark = false, children }: { dark?: boolean; children: ReactNode }) {
  return <ThemeProvider dom={dark ? DARK_DOM : LIGHT_DOM}>{children}</ThemeProvider>
}
