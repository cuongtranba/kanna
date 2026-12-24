import type { Frame } from "#e2e/research/gpu-rendering/lab/log/painter.ts"

export type PainterRequest = { kind: "start"; canvas: OffscreenCanvas } | { kind: "paint"; frame: Frame } | { kind: "lose" }
export type PainterReply = { kind: "ready" } | { kind: "painted" } | { kind: "lost"; reason: string }
