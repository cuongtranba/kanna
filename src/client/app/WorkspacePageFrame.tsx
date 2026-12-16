import type { ReactNode } from "react"
import { Menu } from "lucide-react"
import { Button } from "../components/ui/button"
import { useKannaStateStore } from "../stores/kannaStateStore"

export function WorkspacePageFrame({ children, offline = false }: { children: ReactNode; offline?: boolean }) {
  const setSidebarOpen = useKannaStateStore((store) => store.setSidebarOpen)
  return (
    <div className="flex min-h-0 flex-1 flex-col overflow-y-auto bg-background">
      <div className="sticky top-0 z-10 flex shrink-0 items-center border-b border-border bg-background px-2 py-1 md:hidden">
        <Button variant="ghost" size="icon-mobile" aria-label="Open sidebar" onClick={() => setSidebarOpen(true)}>
          <Menu aria-hidden className="size-5" />
        </Button>
      </div>
      <div className="mx-auto w-full max-w-[880px] px-4 pb-16 pt-8 md:px-8 md:pt-14">
        {offline ? (
          <p role="status" className="mb-6 rounded-lg border border-border bg-muted px-3 py-2 text-sm text-muted-foreground">
            Reconnecting to Kanna. These are the last sessions it reported, so they may be out of date. Starting a session waits until it is back.
          </p>
        ) : null}
        {children}
      </div>
    </div>
  )
}
