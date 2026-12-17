import type { ReactNode } from "react"

export function WorkspacePageFrame({ children, offline = false }: { children: ReactNode; offline?: boolean }) {
  return (
    <div className="flex min-h-0 flex-1 flex-col overflow-y-auto bg-background">
      <div className="mx-auto w-full max-w-[880px] px-4 pb-16 pt-8 md:px-8 md:pt-14">
        {offline ? (
          <p role="status" className="mb-6 rounded-lg border border-border bg-muted px-3 py-2 text-sm text-muted-foreground">
            Reconnecting to Kanna. This is what it last reported, so it may be out of date. Starting sessions and other changes wait until it is back.
          </p>
        ) : null}
        {children}
      </div>
    </div>
  )
}
