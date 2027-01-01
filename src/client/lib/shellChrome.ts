
export const SHELL_TOP_BAND_VAR = "--shell-top-band"

export const SHELL_TOP_BAND_CLASS =
  "h-[var(--shell-top-band)] max-h-[var(--shell-top-band)]"

export const SHELL_CONTENT_CARD_CLASS =
  "relative min-w-0 bg-background rail:my-2 rail:mr-2 rail:rounded-[17px] rail:border rail:border-frame-border shadow-frame"

export const SHELL_CONTENT_CARD_RAIL_HIDDEN_CLASS = "rail:ml-2"

const RAIL_DRAWER_NARROWEST_PX = 250
const RAIL_DRAWER_WIDEST_PX = 320
const RAIL_DRAWER_PAGE_STRIP_PX = 56

export function railDrawerWidth(viewportWidth: number): number {
  return Math.min(RAIL_DRAWER_WIDEST_PX, Math.max(RAIL_DRAWER_NARROWEST_PX, viewportWidth - RAIL_DRAWER_PAGE_STRIP_PX))
}
