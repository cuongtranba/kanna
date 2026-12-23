export interface TonePairing {
  readonly name: string
  readonly fg: string
  readonly bg: string
  readonly alpha: number
  readonly base: string
}

export const TONE_PAIRINGS = [
  { name: "mark/live", fg: "foreground", bg: "card", alpha: 1, base: "card" },
  { name: "mark/idle", fg: "muted-foreground", bg: "card", alpha: 1, base: "card" },
  { name: "mark/attention", fg: "warning-text", bg: "card", alpha: 1, base: "card" },
  { name: "mark/failed", fg: "destructive-text", bg: "card", alpha: 1, base: "card" },
  { name: "ink/success", fg: "success-text", bg: "card", alpha: 1, base: "card" },
  { name: "ink/info", fg: "info-text", bg: "card", alpha: 1, base: "card" },
  { name: "error/api", fg: "destructive-text", bg: "destructive", alpha: 0.1, base: "background" },
  { name: "action/destructive-filled", fg: "destructive-filled-foreground", bg: "destructive-filled", alpha: 1, base: "background" },
  { name: "meta/page", fg: "row-meta", bg: "background", alpha: 1, base: "background" },
  { name: "meta/row-hover", fg: "row-meta", bg: "row-hover", alpha: 1, base: "background" },
  { name: "meta/dialog", fg: "row-meta", bg: "popover", alpha: 1, base: "popover" },
  { name: "ink/waiting-row-hover", fg: "status-waiting", bg: "row-hover", alpha: 1, base: "background" },
  { name: "ink/idle-hover", fg: "status-text-on-hover", bg: "hover", alpha: 1, base: "background" },
  { name: "ink/waiting-hover", fg: "status-waiting-on-hover", bg: "hover", alpha: 1, base: "background" },
  { name: "ink/running-hover", fg: "status-running-on-hover", bg: "hover", alpha: 1, base: "background" },
  { name: "ink/failed-hover", fg: "destructive-text-on-hover", bg: "hover", alpha: 1, base: "background" },
] as const satisfies readonly TonePairing[]

export type TonePairingName = (typeof TONE_PAIRINGS)[number]["name"]

export const STATUS_PILL_CLASS: Record<"outdated" | "partial" | "unknown", string> = {
  outdated: "border-warning/40 text-warning-text bg-warning/10",
  partial: "border-warning/40 text-warning-text bg-warning/10",
  unknown: "border-border text-muted-foreground bg-muted/40",
}
