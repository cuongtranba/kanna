import type { ReactNode } from "react"
import { renderToStaticMarkup } from "react-dom/server"
import { TestThemeProvider } from "#client/lib/testing/TestThemeProvider.tsx"

export function renderThemed(node: ReactNode, dark = false): string {
  return renderToStaticMarkup(<TestThemeProvider dark={dark}>{node}</TestThemeProvider>)
}
