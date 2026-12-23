import { useCallback, useEffect, useMemo } from "react"
import { useLocation, useNavigate } from "react-router-dom"
import { collectPanes, fallbackPathAfterClose, pageTargetForPath, type PageTabTarget, type PaneTabTarget, chatPath } from "#client/lib/paneTree/index.ts"
import { usePaneLayoutStore } from "#client/stores/paneLayoutStore.ts"
import { useAppGlobalContext } from "#client/app/AppGlobalProvider.tsx"
import type { DomPort } from "#client/ports/domPort.ts"

interface RouteTabSyncArgs {
  activeChatId: string | null
  routeBoardId: string | undefined
  dom: DomPort
}

export interface RouteTabSync {
  routePage: PageTabTarget | null
  syncUrlToFocusedTab: () => void
  closeRoutedTab: (tabId: string, target: PaneTabTarget) => void
}

export function useRouteTabSync({ activeChatId, routeBoardId, dom }: RouteTabSyncArgs): RouteTabSync {
  const location = useLocation()
  const navigate = useNavigate()
  const chatNavigator = useAppGlobalContext().chatNavigator
  const openTab = usePaneLayoutStore((s) => s.openTab)
  const closeTab = usePaneLayoutStore((s) => s.closeTab)
  const getPaneLayout = usePaneLayoutStore((s) => s.getLayout)
  const pathname = location.pathname
  const locationKey = location.key

  const routePage = useMemo(() => pageTargetForPath(pathname), [pathname])

  useEffect(() => {
    if (routePage) {
      openTab(routePage)
      return
    }
    if (activeChatId) openTab({ kind: "chat", chatId: activeChatId })
    if (routeBoardId) openTab({ kind: "board", boardId: routeBoardId })
  }, [locationKey, routePage, activeChatId, routeBoardId, openTab])

  const syncUrlToFocusedTab = useCallback(() => {
    const layout = getPaneLayout()
    const pane = collectPanes(layout.root).find((candidate) => candidate.id === layout.focusedPaneId)
    const target = pane?.tabs.find((tab) => tab.tabId === pane.focusedTabId)?.target
    const current = dom.getPathname()
    if (target?.kind === "chat" && current !== chatPath(target.chatId)) {
      chatNavigator.openChat(target.chatId)
    }
    if (target?.kind === "page" && current !== target.path) {
      navigate(target.path)
    }
  }, [getPaneLayout, dom, chatNavigator, navigate])

  const closeRoutedTab = useCallback(
    (tabId: string, target: PaneTabTarget) => {
      closeTab(tabId)
      const ownsUrl =
        target.kind === "page"
          ? routePage?.page === target.page
          : target.kind === "chat" && !routePage && target.chatId === activeChatId
      if (!ownsUrl) return
      const fallback = fallbackPathAfterClose(getPaneLayout())
      if (fallback !== dom.getPathname()) navigate(fallback)
    },
    [closeTab, getPaneLayout, routePage, activeChatId, dom, navigate],
  )

  return { routePage, syncUrlToFocusedTab, closeRoutedTab }
}
