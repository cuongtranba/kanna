import { useEffect, type ReactNode } from "react"
import { collectPanes, type PaneLayout } from "../../lib/paneTree"
import { ReadingPositionStore } from "../../stores/readingPositionStore"

function ForgetClosedTabs({ layout }: { layout: PaneLayout }) {
  const keepOnly = ReadingPositionStore.useScopedStore((store) => store.keepOnly)
  useEffect(() => {
    keepOnly(collectPanes(layout.root).flatMap((pane) => pane.tabs.flatMap(({ target }) => (target.kind === "chat" ? [{ chatId: target.chatId, paneId: pane.id }] : []))))
  }, [keepOnly, layout])
  return null
}

export function ReadingPositionScope({ layout, children }: { layout: PaneLayout, children: ReactNode }) {
  return (
    <ReadingPositionStore.Provider init={undefined}>
      {children}
      <ForgetClosedTabs layout={layout} />
    </ReadingPositionStore.Provider>
  )
}
