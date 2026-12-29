import type { ReactNode } from "react"
import { cn } from "#client/lib/utils.ts"

export interface EnvironmentTableColumn {
  readonly label: string
  readonly width: string
  readonly end?: boolean
}

const edgePadding = (index: number, count: number) => cn(index === 0 && "pl-[18px]", index === count - 1 && "pr-[18px]")

export function EnvironmentTable({ label, minWidth, columns, children }: {
  readonly label: string
  readonly minWidth: string
  readonly columns: readonly EnvironmentTableColumn[]
  readonly children: ReactNode
}) {
  return (
    <div role="region" aria-label={label} tabIndex={0} className="overflow-x-auto rounded-[14px] border border-card-border focus-visible:outline-2 focus-visible:outline-brand">
      <table className={cn("w-full text-sm", minWidth)}>
        <thead>
          <tr className="border-b border-border">
            {columns.map((column, index) => (
              <th key={column.label} scope="col" className={cn("px-3 py-2.5 text-13 font-normal text-muted-foreground", column.width, column.end ? "text-right" : "text-left", edgePadding(index, columns.length))}>
                {column.label}
              </th>
            ))}
          </tr>
        </thead>
        <tbody className="divide-y divide-border">{children}</tbody>
      </table>
    </div>
  )
}

export function EnvironmentTableName({ children, note }: { readonly children: ReactNode; readonly note?: string | null }) {
  return (
    <th scope="row" className="py-3 pl-[18px] pr-3 text-left font-medium">
      {children}
      {note ? <div className="text-13 font-normal text-muted-foreground">{note}</div> : null}
    </th>
  )
}
