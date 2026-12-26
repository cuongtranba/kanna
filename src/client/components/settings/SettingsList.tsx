import { useId, type ReactNode } from "react"
import { Pencil, Trash2 } from "lucide-react"
import { Button } from "#client/components/ui/button.tsx"
import { cn } from "#client/lib/utils.ts"

export function SettingsRow({
  title,
  description,
  children,
  bordered = true,
  alignStart = false,
}: {
  title: string
  description: ReactNode
  children: ReactNode
  bordered?: boolean
  alignStart?: boolean
}) {
  const titleId = useId()
  const descriptionId = useId()
  return (
    <div role="group" aria-labelledby={titleId} aria-describedby={descriptionId} className={cn("@container", bordered && "border-t border-border")}>
      <div
        className={cn(
          "flex flex-col gap-4 py-5 @xl:flex-row @xl:justify-between @xl:gap-8",
          alignStart ? "@xl:items-start" : "@xl:items-center"
        )}
      >
        <div className="min-w-0 max-w-xl">
          <div id={titleId} className="text-sm font-medium text-foreground">{title}</div>
          <div id={descriptionId} className="mt-1 text-13 text-muted-foreground">{description}</div>
        </div>
        <div className="flex min-w-0 items-center justify-start @xl:shrink-0 @xl:justify-end">{children}</div>
      </div>
    </div>
  )
}

export function SettingsEmptyState({ message, children }: { message: string; children?: ReactNode }) {
  return (
    <div className="flex flex-col items-start gap-3 py-2">
      <p className="text-sm leading-[1.65] text-muted-foreground">{message}</p>
      {children}
    </div>
  )
}

export function SettingsList({ children }: { children: ReactNode }) {
  return <ul className="flex flex-col divide-y rounded-md border">{children}</ul>
}

export function SettingsRowActions({
  label,
  onEdit,
  onDelete,
  deletePending = false,
}: {
  label: string
  onEdit: () => void
  onDelete: () => void
  deletePending?: boolean
}) {
  return (
    <>
      <Button variant="ghost" size="sm" onClick={onEdit} aria-label={`Edit ${label}`}>
        <Pencil className="h-4 w-4" />
      </Button>
      <Button variant="ghost" size="sm" onClick={onDelete} pending={deletePending} aria-label={`Delete ${label}`}>
        <Trash2 className="h-4 w-4" />
      </Button>
    </>
  )
}
