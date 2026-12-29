import type { ReactNode } from "react"

export function EnvironmentBlock({ title, description, action, children }: {
  readonly title: string
  readonly description: string
  readonly action?: ReactNode
  readonly children?: ReactNode
}) {
  return (
    <section aria-label={title} className="border-t border-border py-5 first:border-t-0 first:pt-0">
      <div className="flex flex-wrap items-center justify-between gap-x-8 gap-y-3">
        <div className="min-w-0 max-w-xl flex-[1_1_320px]">
          <div className="text-sm font-medium">{title}</div>
          <div className="mt-1 text-13 text-muted-foreground">{description}</div>
        </div>
        {action}
      </div>
      {children ? <div className="mt-3.5">{children}</div> : null}
    </section>
  )
}
