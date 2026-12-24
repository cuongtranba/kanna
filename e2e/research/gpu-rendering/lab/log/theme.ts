import type { Theme } from "#e2e/research/gpu-rendering/lab/log/painter.ts"

export const LOG_FONT_SIZE = 13
export const LOG_FONT_FAMILY = "ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace"

export const DARK_THEME: Theme = {
  background: "#000000",
  foreground: "#f8fafc",
  selection: "rgba(248,250,252,0.28)",
  colors: [
    "#0f172a", "#f87171", "#4ade80", "#facc15", "#60a5fa", "#c084fc", "#22d3ee", "#cbd5e1",
    "#64748b", "#fca5a5", "#86efac", "#fde047", "#93c5fd", "#d8b4fe", "#67e8f9", "#f8fafc",
  ],
}

export function colorOf(theme: Theme, index: number): string {
  return theme.colors[index] ?? theme.foreground
}
