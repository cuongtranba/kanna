export const BREAKPOINT_MD = 768

function isMeasured(width: number): boolean {
  return Number.isFinite(width) && width > 0
}

export function isMobileViewport(width: number): boolean {
  return isMeasured(width) && width < BREAKPOINT_MD
}

export function isDesktopViewport(width: number): boolean {
  return isMeasured(width) && width >= BREAKPOINT_MD
}

export const RAIL_DRAWER_MAX_WIDTH = 800

export const DRAWER_OPENER_ATTRIBUTE = "data-drawer-opener"

export const DRAWER_ATTRIBUTE = "data-drawer"

export const PANE_ATTRIBUTE = "data-pane-id"

export function isDrawerViewport(width: number): boolean {
  return isMeasured(width) && width <= RAIL_DRAWER_MAX_WIDTH
}

export const ROOMY_MAX_WIDTH = 580

export function isRoomyViewport(width: number): boolean {
  return isMeasured(width) && width <= ROOMY_MAX_WIDTH
}

export const COMPACT_RAIL_MAX_WIDTH = 1000

export function isCompactRailViewport(width: number): boolean {
  return isMeasured(width) && width <= COMPACT_RAIL_MAX_WIDTH
}
