import { cn } from "#client/lib/utils.ts"

export const RAIL_BUTTON_CLASS =
  "flex w-full min-h-[37px] items-center gap-[11px] rounded-[9px] px-2.5 py-2 text-left text-sm leading-[1.45] transition-colors duration-150 motion-reduce:transition-none focus-visible:outline focus-visible:outline-2 focus-visible:outline-brand"

export const RAIL_ACTION_TONE = "mb-[9px] border border-card-border bg-card px-[9px] py-[7px] font-[550] text-rail-text-active hover:bg-hover"

export const RAIL_CHIP_CLASS =
  "inline-flex min-h-7 items-center gap-1.5 rounded-[9px] px-2 text-13 text-muted-foreground transition-colors duration-150 hover:bg-hover hover:text-rail-text-active aria-pressed:bg-selected aria-pressed:font-[550] aria-pressed:text-rail-text-active motion-reduce:transition-none focus-visible:outline focus-visible:outline-2 focus-visible:outline-brand"

export const RAIL_HEADING_CLASS = "mx-2.5 mb-[7px] mt-[25px] text-13 font-[550] leading-[1.45] text-muted-foreground"

export const RAIL_ICON_BUTTON_CLASS =
  "flex size-7 shrink-0 items-center justify-center rounded-[7px] text-rail-text transition-colors duration-150 hover:bg-selected motion-reduce:transition-none focus-visible:outline focus-visible:outline-2 focus-visible:outline-brand"

export function railButtonTone(active: boolean): string {
  return active ? "bg-selected font-[550] text-rail-text-active" : "text-rail-text hover:bg-hover"
}

export function railButtonClass(active: boolean, className?: string): string {
  return cn(RAIL_BUTTON_CLASS, railButtonTone(active), className)
}
