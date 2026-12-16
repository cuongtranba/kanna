const TAB_PREFIX = "tab:"
const STRIP_PREFIX = "strip:"

export type PaneDndTarget =
  | { kind: "tab"; tabId: string }
  | { kind: "strip"; paneId: string }
  | { kind: "pane"; paneId: string }

export function tabDragId(tabId: string): string {
  return TAB_PREFIX + tabId
}

export function stripDropId(paneId: string): string {
  return STRIP_PREFIX + paneId
}

export function parsePaneDndId(id: string | number): PaneDndTarget {
  const value = String(id)
  if (value.startsWith(TAB_PREFIX)) return { kind: "tab", tabId: value.slice(TAB_PREFIX.length) }
  if (value.startsWith(STRIP_PREFIX)) return { kind: "strip", paneId: value.slice(STRIP_PREFIX.length) }
  return { kind: "pane", paneId: value }
}
