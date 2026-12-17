import type { DesktopRequestName, DesktopRequests, DesktopView } from "#beacon/desktop/desktop-types.ts"
import type { DesktopLocale } from "#beacon/desktop/strings.ts"

export interface DesktopBridge {
  request<K extends DesktopRequestName>(
    name: K,
    params: DesktopRequests[K]["params"],
  ): Promise<DesktopRequests[K]["response"]>
  onView(listener: (view: DesktopView) => void): () => void
  announceLocale(locale: DesktopLocale): void
}

export const NO_PARAMS: Record<string, never> = {}
