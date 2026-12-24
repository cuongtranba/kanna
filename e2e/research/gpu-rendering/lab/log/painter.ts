export interface Theme {
  background: string
  foreground: string
  selection: string
  colors: readonly string[]
}

export interface RowSpan {
  text: string
  column: number
  cells: number
  color: number
  href?: string
}

export interface PaintRow {
  key: number
  line: number
  start: number
  spans: readonly RowSpan[]
  selected: readonly [from: number, to: number] | null
}

export interface Viewport {
  epoch: number
  dpr: number
  width: number
  height: number
  columns: number
  cellWidth: number
  lineHeight: number
  baseline: number
  advance: number
  font: string
  theme: Theme
}

export interface Frame {
  viewport: Viewport
  firstRow: number
  rows: readonly PaintRow[]
  offset: number
}

export interface Painter {
  paint(frame: Frame): void
  drained(): Promise<void>
  readonly lost: Promise<string>
  lose(): void
  bytes(): number
  dispose(): void
}

export type PainterFactory = (stage: HTMLElement) => Painter | Promise<Painter>
